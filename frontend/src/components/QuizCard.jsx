import { useState } from "react";
import { studyApi } from "../api/novaApi";

export default function QuizCard({ onActivity }) {
  const [topic, setTopic] = useState("");
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function generate(e) {
    e.preventDefault();
    if (!topic.trim()) return;

    setLoading(true);
    setError("");

    try {
      const data = await studyApi.generateQuiz(topic.trim());
      setQuiz(data);
      setAnswers(Array(data.questions.length).fill(null));
      setResult(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!quiz || answers.some((answer) => answer === null)) {
      setError("Choose an answer for every question.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await studyApi.submitQuiz(quiz.id, answers);
      setResult(data);
      onActivity?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="study-panel">
      <div className="study-section-heading">
        <div>
          <h2>Quiz</h2>
          <p>Test yourself. Missed answers go to your Mistake journal.</p>
        </div>
      </div>

      <form className="study-generate" onSubmit={generate}>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="Enter a quiz topic"
          maxLength={200}
          required
        />
        <button className="study-primary" disabled={loading}>
          {loading ? "Working…" : "Generate quiz"}
        </button>
      </form>

      {error && <p className="study-error">{error}</p>}

      {result && (
        <div className="quiz-score">
          <strong>{result.score} / {result.total}</strong>
          <span>Nice work showing up. Review the explanations below.</span>
        </div>
      )}

      {quiz && (
        <div className="quiz-list">
          {quiz.questions.map((question, index) => (
            <div className="quiz-question" key={index}>
              <h3>{index + 1}. {question.question}</h3>

              <div className="quiz-options">
                {question.options.map((option, optionIndex) => (
                  <label
                    key={optionIndex}
                    className={answers[index] === optionIndex ? "selected" : ""}
                  >
                    <input
                      type="radio"
                      name={`question-${index}`}
                      checked={answers[index] === optionIndex}
                      disabled={!!result}
                      onChange={() => {
                        setAnswers((current) =>
                          current.map((answer, i) => i === index ? optionIndex : answer)
                        );
                      }}
                    />
                    {option}
                  </label>
                ))}
              </div>

              {result && (
                <div className={result.results[index].correct ? "quiz-feedback correct" : "quiz-feedback"}>
                  <strong>
                    {result.results[index].correct ? "Correct" : "Not quite"}
                  </strong>
                  <p>Answer: {result.results[index].correct_answer}</p>
                  <p>{result.results[index].explanation}</p>
                </div>
              )}
            </div>
          ))}

          {!result && (
            <button className="study-primary" disabled={loading} onClick={submit}>
              {loading ? "Checking…" : "Submit quiz"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
