import re


_DISTRESS_PATTERNS = [
    r"\bkill myself\b",
    r"\bend my (?:own )?life\b",
    r"\bsuicid(?:e|al)\b",
    r"\bwant to die\b",
    r"\bwanna die\b",
    r"\bdon'?t want to (?:live|be here|wake up)\b",
    r"\bdo not want to (?:live|be here|wake up)\b",
    r"\bhurt myself\b",
    r"\bharm myself\b",
    r"\bself[- ]harm\b",
    r"\bno reason to live\b",
    r"\bbetter off without me\b",
    r"\bthinking of ending it all\b",
]

_DISTRESS_RE = re.compile("|".join(_DISTRESS_PATTERNS), re.IGNORECASE)

SAFETY_NOTE = """\
IMPORTANT: The user's latest message may signal serious distress or thoughts
of self-harm. A keyword match is not a diagnosis; respond to the actual message.

- Pause jokes, study exercises, visual diagrams and productivity advice.
- Respond calmly and compassionately. Thank the user for sharing.
- If the message suggests possible current danger, ask directly and gently
  whether they are safe and whether they might act on thoughts of self-harm.
- Encourage them to contact a trusted person who can be with them.
- If danger is immediate or they may act soon, urge them to call local emergency
  services now or go to the nearest emergency department.
- Suggest a local crisis helpline where appropriate; do not invent a number or
  assume a country.
- Do not provide self-harm instructions, promise secrecy or claim to be a
  therapist. Do not guilt or lecture the user.
- If the phrase was clearly educational, historical or about someone else,
  respond in context rather than assuming the user is personally in danger.
"""


def check_distress(text: str) -> bool:
    return bool(_DISTRESS_RE.search(text or ""))