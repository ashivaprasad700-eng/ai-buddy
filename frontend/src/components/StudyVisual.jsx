import { useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import "../styles/study-visual.css";

const MAX_STEPS = 8;
const MAX_NODES = 6;
const MAX_RAW_LENGTH = 20000;

function validText(value, maxLength) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength
  );
}

export function parseStudyVisual(raw) {
  if (typeof raw !== "string" || raw.length > MAX_RAW_LENGTH) {
    return null;
  }

  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }

  if (
    !data ||
    typeof data !== "object" ||
    !validText(data.title, 120) ||
    !Array.isArray(data.steps) ||
    data.steps.length < 1 ||
    data.steps.length > MAX_STEPS
  ) {
    return null;
  }

  for (const step of data.steps) {
    if (
      !step ||
      typeof step !== "object" ||
      !validText(step.caption, 300) ||
      !Array.isArray(step.nodes) ||
      step.nodes.length < 1 ||
      step.nodes.length > MAX_NODES
    ) {
      return null;
    }

    for (const node of step.nodes) {
      if (
        !node ||
        typeof node !== "object" ||
        !validText(node.label, 80) ||
        !validText(node.value, 120)
      ) {
        return null;
      }
    }
  }

  return data;
}

export default function StudyVisual({ data }) {
  const [stepIndex, setStepIndex] = useState(0);

  // If the data changes, never read beyond the available steps.
  const currentIndex = Math.min(stepIndex, data.steps.length - 1);
  const step = data.steps[currentIndex];

  return (
    <section className="study-visual" aria-label={data.title}>
      <div className="study-visual-head">
        <div className="study-visual-title">
          <Sparkles size={16} aria-hidden="true" />
          <strong>{data.title}</strong>
        </div>

        <span>
          Step {currentIndex + 1}/{data.steps.length}
        </span>
      </div>

      <div className="study-visual-diagram-wrap">
        <div
          className="study-visual-diagram"
          aria-label={`Sequence: ${step.nodes
            .map((node) => `${node.label}: ${node.value}`)
            .join(", then ")}`}
        >
          {step.nodes.map((node, index) => (
            <div className="study-visual-part" key={index}>
              {index > 0 && (
                <span className="study-visual-arrow" aria-hidden="true">
                  →
                </span>
              )}

              <div className="study-visual-node">
                <span className="study-visual-node-label">{node.label}</span>
                <span className="study-visual-node-value">{node.value}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="study-visual-caption" aria-live="polite">
        {step.caption}
      </p>

      <div className="study-visual-controls">
        <button
          type="button"
          onClick={() => setStepIndex((value) => Math.max(0, value - 1))}
          disabled={currentIndex === 0}
          aria-label="Previous visual step"
        >
          <ChevronLeft size={16} />
          Previous
        </button>

        <button
          type="button"
          onClick={() =>
            setStepIndex((value) =>
              Math.min(data.steps.length - 1, value + 1)
            )
          }
          disabled={currentIndex === data.steps.length - 1}
          aria-label="Next visual step"
        >
          Next step
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  );
}