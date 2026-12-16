from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.security import get_current_user
from ..database import get_db
from ..models import (
    Flashcard,
    QuizResult,
    StudySession,
    StudyTopic,
    User,
    utcnow,
)
from ..study_models import MoodCheckin, StudyMistake, StudyQuiz, TimerReceipt
from ..services import llm, memory_service, study_tools


router = APIRouter(prefix="/study", tags=["study"])


class GenerateRequest(BaseModel):
    topic: str = Field(min_length=1, max_length=200)


class ReviewRequest(BaseModel):
    correct: bool


class QuizSubmitRequest(BaseModel):
    answers: list[int] = Field(min_length=1, max_length=20)


class SessionRequest(BaseModel):
    token: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=200)
    minutes: int = Field(ge=1, le=180)


class MoodRequest(BaseModel):
    mood: int = Field(ge=1, le=5)
    note: str = Field(default="", max_length=1000)


class MistakeUpdate(BaseModel):
    fixed: bool


def clean_topic(topic: str) -> str:
    topic = " ".join(topic.split())
    if not topic:
        raise HTTPException(422, "Please enter a topic.")
    return topic


def naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def update_topic(db: Session, user_id: int, topic: str, performance: float | None):
    row = db.scalar(
        select(StudyTopic).where(
            StudyTopic.user_id == user_id,
            StudyTopic.topic == topic,
        )
    )

    if not row:
        row = StudyTopic(
            user_id=user_id,
            topic=topic,
            subject="",
            mastery=0.0,
            times_studied=0,
        )
        db.add(row)

    row.times_studied = (row.times_studied or 0) + 1
    row.last_studied = utcnow()

    if performance is not None:
        old = row.mastery or 0.0
        row.mastery = max(0.0, min(1.0, old * 0.7 + performance * 0.3))


def card_out(card: Flashcard):
    return {
        "id": card.id,
        "topic": card.topic,
        "front": card.front,
        "back": card.back,
        "box": card.box,
        "next_review": card.next_review,
    }


def mistake_out(row: StudyMistake):
    return {
        "id": row.id,
        "topic": row.topic,
        "question": row.question,
        "chosen": row.chosen,
        "correct_answer": row.correct_answer,
        "explanation": row.explanation,
        "fixed": row.fixed,
        "created_at": row.created_at,
    }


def generate_safely(fn, topic):
    try:
        return fn(topic)
    except ValueError as exc:
        raise HTTPException(502, str(exc)) from exc
    except Exception as exc:
        print(f"[STUDY LLM ERROR] {type(exc).__name__}: {exc}")
        raise HTTPException(502, llm.explain_error(exc)) from exc


@router.post("/flashcards/generate")
def generate_cards(
    data: GenerateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = clean_topic(data.topic)
    generated = generate_safely(study_tools.generate_flashcards, topic)

    cards = [
        Flashcard(
            user_id=user.id,
            topic=topic,
            front=item["front"],
            back=item["back"],
            box=1,
            next_review=utcnow(),
        )
        for item in generated
    ]

    db.add_all(cards)
    update_topic(db, user.id, topic, None)
    db.commit()

    for card in cards:
        db.refresh(card)

    return {"cards": [card_out(card) for card in cards]}


@router.get("/flashcards/due")
def due_cards(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    cards = db.scalars(
        select(Flashcard)
        .where(
            Flashcard.user_id == user.id,
            Flashcard.next_review <= naive_utc(),
        )
        .order_by(Flashcard.next_review, Flashcard.id)
        .limit(100)
    ).all()

    return {"cards": [card_out(card) for card in cards]}


@router.post("/flashcards/{card_id}/review")
def review_card(
    card_id: int,
    data: ReviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    card = db.scalar(
        select(Flashcard).where(
            Flashcard.id == card_id,
            Flashcard.user_id == user.id,
        )
    )

    if not card:
        raise HTTPException(404, "Flashcard not found.")

    if data.correct:
        card.box = min(5, (card.box or 1) + 1)
        days = {2: 2, 3: 4, 4: 7, 5: 14}[card.box]
        card.next_review = utcnow() + timedelta(days=days)
    else:
        card.box = 1
        card.next_review = utcnow() + timedelta(minutes=10)

    update_topic(db, user.id, card.topic, 1.0 if data.correct else 0.0)
    db.commit()
    db.refresh(card)

    return card_out(card)


@router.post("/quiz/generate")
def generate_quiz(
    data: GenerateRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = clean_topic(data.topic)
    questions = generate_safely(study_tools.generate_quiz, topic)

    quiz = StudyQuiz(user_id=user.id, topic=topic, questions=questions)
    db.add(quiz)
    db.commit()
    db.refresh(quiz)

    return {
        "id": quiz.id,
        "topic": topic,
        "questions": [
            {"question": q["question"], "options": q["options"]}
            for q in questions
        ],
    }


@router.post("/quiz/{quiz_id}/submit")
def submit_quiz(
    quiz_id: int,
    data: QuizSubmitRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    quiz = db.scalar(
        select(StudyQuiz).where(
            StudyQuiz.id == quiz_id,
            StudyQuiz.user_id == user.id,
        )
    )

    if not quiz:
        raise HTTPException(404, "Quiz not found.")

    if quiz.submitted:
        raise HTTPException(409, "This quiz has already been submitted.")

    questions = quiz.questions

    if len(data.answers) != len(questions) or any(a not in range(4) for a in data.answers):
        raise HTTPException(422, "Answer every question before submitting.")

    score = 0
    results = []
    wrong = []

    for question, answer in zip(questions, data.answers):
        correct = answer == question["answer"]
        score += int(correct)

        result = {
            "question": question["question"],
            "chosen": question["options"][answer],
            "correct_answer": question["options"][question["answer"]],
            "explanation": question["explanation"],
            "correct": correct,
        }

        results.append(result)

        if not correct:
            wrong.append(result)
            db.add(
                StudyMistake(
                    user_id=user.id,
                    topic=quiz.topic,
                    question=result["question"],
                    chosen=result["chosen"],
                    correct_answer=result["correct_answer"],
                    explanation=result["explanation"],
                )
            )

    quiz.submitted = True

    db.add(
        QuizResult(
            user_id=user.id,
            topic=quiz.topic,
            score=score,
            total=len(questions),
            mistakes=wrong,
        )
    )

    update_topic(db, user.id, quiz.topic, score / len(questions))
    db.commit()

    return {"score": score, "total": len(questions), "results": results}


@router.get("/mistakes")
def list_mistakes(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(StudyMistake)
        .where(StudyMistake.user_id == user.id)
        .order_by(StudyMistake.created_at.desc())
        .limit(200)
    ).all()

    return {"mistakes": [mistake_out(row) for row in rows]}


def get_mistake(db: Session, user_id: int, mistake_id: int):
    row = db.scalar(
        select(StudyMistake).where(
            StudyMistake.id == mistake_id,
            StudyMistake.user_id == user_id,
        )
    )

    if not row:
        raise HTTPException(404, "Mistake not found.")

    return row


@router.patch("/mistakes/{mistake_id}")
def update_mistake(
    mistake_id: int,
    data: MistakeUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = get_mistake(db, user.id, mistake_id)
    row.fixed = data.fixed
    db.commit()
    db.refresh(row)
    return mistake_out(row)


@router.post("/mistakes/{mistake_id}/flashcard")
def mistake_to_card(
    mistake_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = get_mistake(db, user.id, mistake_id)

    card = Flashcard(
        user_id=user.id,
        topic=row.topic,
        front=row.question,
        back=f"{row.correct_answer}\n\n{row.explanation}",
        box=1,
        next_review=utcnow(),
    )

    db.add(card)
    db.commit()
    db.refresh(card)

    return card_out(card)


@router.post("/sessions")
def save_session(
    data: SessionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = clean_topic(data.topic)

    existing = db.scalar(
        select(TimerReceipt).where(TimerReceipt.token == data.token)
    )

    if existing:
        if existing.user_id != user.id:
            raise HTTPException(409, "Session token already used.")
        return {"saved": True, "duplicate": True}

    db.add(TimerReceipt(user_id=user.id, token=data.token))
    db.add(
        StudySession(
            user_id=user.id,
            topic=topic,
            minutes=data.minutes,
            kind="pomodoro",
            started_at=utcnow() - timedelta(minutes=data.minutes),
        )
    )
    update_topic(db, user.id, topic, None)
    db.commit()

    return {"saved": True, "duplicate": False}


@router.post("/mood")
def save_mood(
    data: MoodRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    note = data.note.strip()
    row = MoodCheckin(user_id=user.id, mood=data.mood, note=note)
    db.add(row)
    db.commit()
    db.refresh(row)

    memory_saved = False

    if data.mood <= 2:
        text = f"On {datetime.now(timezone.utc).date().isoformat()}, the user reported a low mood ({data.mood}/5)."
        if note:
            text += f" They wrote: {note}"

        try:
            memory_service.save_memory(
                db,
                user.id,
                text=text,
                category="emotion",
                importance=6,
            )
            memory_saved = True
        except Exception as exc:
            db.rollback()
            print(f"[MOOD MEMORY ERROR] {type(exc).__name__}: {exc}")

    return {
        "id": row.id,
        "mood": row.mood,
        "note": row.note,
        "created_at": row.created_at,
        "memory_saved": memory_saved,
    }


@router.get("/mood")
def mood_history(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(MoodCheckin)
        .where(MoodCheckin.user_id == user.id)
        .order_by(MoodCheckin.created_at.desc())
        .limit(14)
    ).all()

    return {
        "checkins": [
            {
                "id": row.id,
                "mood": row.mood,
                "note": row.note,
                "created_at": row.created_at,
            }
            for row in rows
        ]
    }


@router.get("/summary")
def summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    sessions = db.scalars(
        select(StudySession)
        .where(StudySession.user_id == user.id)
        .order_by(StudySession.started_at.desc())
    ).all()

    today = datetime.now(timezone.utc).date()
    dates = {session.started_at.date() for session in sessions if session.started_at}

    today_minutes = sum(
        session.minutes
        for session in sessions
        if session.started_at and session.started_at.date() == today
    )

    day = today if today in dates else today - timedelta(days=1)
    streak = 0

    while day in dates:
        streak += 1
        day -= timedelta(days=1)

    topics = db.scalars(
        select(StudyTopic)
        .where(StudyTopic.user_id == user.id)
        .order_by(StudyTopic.last_studied.desc())
        .limit(8)
    ).all()

    return {
        "today_minutes": today_minutes,
        "streak": streak,
        "topics": [
            {
                "topic": row.topic,
                "mastery": row.mastery,
                "times_studied": row.times_studied,
            }
            for row in topics
        ],
    }
