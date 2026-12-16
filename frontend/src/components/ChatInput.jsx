import { useEffect, useRef, useState } from "react";
import { ArrowUp, Paperclip, X, FileText } from "lucide-react";
import VoiceControls from "./VoiceControls";

const SUPPORTED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
  ".txt",
  ".pptx",
]);

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const MAX_MESSAGE_LENGTH = 30000;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 4;

function extensionOf(name) {
  const match = (name || "").toLowerCase().match(/\.[^.]+$/);
  return match ? match[0] : "";
}

function normalizeClipboardFile(file) {
  const extension = extensionOf(file.name);

  if (SUPPORTED_EXTENSIONS.has(extension)) {
    return file;
  }

  // Screenshots often arrive without a useful filename.
  const imageExtensions = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };

  const imageExtension = imageExtensions[file.type];

  if (!imageExtension) {
    return file;
  }

  return new File(
    [file],
    `pasted-image-${Date.now()}${imageExtension}`,
    {
      type: file.type,
      lastModified: file.lastModified || Date.now(),
    }
  );
}

function PendingFile({ file, onRemove }) {
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    if (!IMAGE_TYPES.has(file.type)) {
      setPreviewUrl("");
      return undefined;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="pending-file">
      {previewUrl ? (
        <img src={previewUrl} alt="" />
      ) : (
        <div className="pending-file-icon">
          <FileText size={18} />
        </div>
      )}

      <div className="pending-file-name" title={file.name}>
        {file.name}
      </div>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
      >
        <X size={15} />
      </button>
    </div>
  );
}

export default function ChatInput({
  onSend,
  disabled,
  error,
  onVoice,
  onCall,
  droppedFiles,
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState("");
  const [sending, setSending] = useState(false);
  const [recoverableDraft, setRecoverableDraft] = useState(null);

  const ref = useRef(null);
  const fileRef = useRef(null);
  const handledDropRef = useRef(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  useEffect(() => {
    if (!droppedFiles?.files) return;

    // Avoid processing the same drop twice in React Strict Mode.
    if (handledDropRef.current === droppedFiles) return;

    handledDropRef.current = droppedFiles;
    addFiles(droppedFiles.files);
  }, [droppedFiles]);

  async function submit() {
    if (
      (!text.trim() && files.length === 0) ||
      disabled ||
      submittingRef.current ||
      recoverableDraft
    ) {
      return;
    }

    const draft = {
      text,
      files: [...files],
    };

    // Lock immediately, including while a new chat or uploads are created.
    submittingRef.current = true;
    setSending(true);

    // Clear the composer immediately, not after Nova finishes replying.
    setText("");
    setFiles([]);
    setFileError("");

    try {
      const result = await onSend(draft.text, draft.files);

      if (!result) {
        setRecoverableDraft(draft);
      }
    } catch {
      setRecoverableDraft(draft);
      setFileError("Could not send the message. You can restore the draft.");
    } finally {
      submittingRef.current = false;
      setSending(false);
    }
  }

  function restoreDraft() {
    if (!recoverableDraft) return;

    // Never overwrite a new draft the user has started typing.
    if (text.length > 0 || files.length > 0) {
      setFileError(
        "Clear or save your current draft first, then restore the earlier draft."
      );
      return;
    }

    setText(recoverableDraft.text);
    setFiles(recoverableDraft.files);
    setRecoverableDraft(null);
    setFileError("");
    ref.current?.focus();
  }

  function discardRecoverableDraft() {
    setRecoverableDraft(null);
    setFileError("");
  }

  function addFiles(incomingFiles) {
    if (disabled || submittingRef.current) return;

    const incoming = Array.from(incomingFiles || []);
    const accepted = [];
    const errors = [];

    for (const original of incoming) {
      const file = normalizeClipboardFile(original);
      const extension = extensionOf(file.name);

      if (!SUPPORTED_EXTENSIONS.has(extension)) {
        errors.push(
          "Use JPEG, PNG, WebP, PDF, UTF-8 TXT, or PPTX files."
        );
        continue;
      }

      if (file.size === 0) {
        errors.push(`${file.name} is empty.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name} exceeds the 10 MB limit.`);
        continue;
      }

      accepted.push(file);
    }

    setFiles((current) => {
      const available = Math.max(0, MAX_FILES - current.length);
      return [...current, ...accepted.slice(0, available)];
    });

    if (files.length + accepted.length > MAX_FILES) {
      errors.push("A message can include at most 4 files.");
    }

    setFileError(errors.join(" "));
  }

  function chooseFiles(event) {
    addFiles(event.target.files);
    event.target.value = "";
  }

  function removeFile(index) {
    setFiles((current) => current.filter((_, i) => i !== index));
  }

  function handlePaste(event) {
    const clipboard = event.clipboardData;
    if (!clipboard) return;

    let pastedFiles = Array.from(clipboard.files || []);

    if (pastedFiles.length === 0) {
      pastedFiles = Array.from(clipboard.items || [])
        .filter((item) => item.kind === "file")
        .map((item) => item.getAsFile())
        .filter(Boolean);
    }

    if (pastedFiles.length > 0) {
      event.preventDefault();
      addFiles(pastedFiles);
    }

    // Normal text paste is left to the browser.
  }

  function onKeyDown(event) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  }

  const controlsDisabled = disabled || sending;

  return (
    <div className="composer">
      {error && <div className="error-banner">{error}</div>}

      {recoverableDraft && (
        <div className="attachment-error" role="alert">
          The send did not finish. Check the chat before retrying: the
          message may already have been saved.
          {" "}
          <button type="button" onClick={restoreDraft}>
            Restore unsent draft
          </button>
          {" "}
          <button type="button" onClick={discardRecoverableDraft}>
            Discard saved draft
          </button>
        </div>
      )}

      {(fileError || files.length > 0) && (
        <div className="pending-attachments">
          {files.map((file, index) => (
            <PendingFile
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
              file={file}
              onRemove={() => removeFile(index)}
            />
          ))}

          {fileError && (
            <div className="attachment-error">{fileError}</div>
          )}
        </div>
      )}

      <div className="composer-box">
        <VoiceControls
          disabled={controlsDisabled}
          onSend={onVoice}
          onCall={onCall}
        />

        <button
          type="button"
          className="attach-btn"
          disabled={controlsDisabled || files.length >= MAX_FILES}
          onClick={() => fileRef.current?.click()}
          aria-label="Attach files"
        >
          <Paperclip size={18} />
        </button>

        <input
          ref={fileRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.pptx,image/jpeg,image/png,image/webp,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          multiple
          hidden
          onChange={chooseFiles}
        />

        <textarea
          ref={ref}
          rows={1}
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Message Nova…"
          aria-label="Message"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={handlePaste}
        />

        <button
          type="button"
          className="send-btn"
          onClick={submit}
          disabled={
            controlsDisabled ||
            Boolean(recoverableDraft) ||
            (!text.trim() && files.length === 0)
          }
          aria-label="Send message"
        >
          <ArrowUp size={18} />
        </button>
      </div>

      <p className="composer-hint">
        Nova is an AI and can make mistakes. Attachment content is sent to
        Gemini. Up to 4 files, 10 MB each. PDF and PPTX text extraction is
        limited; slide images and charts are not analyzed. PDFs without text
        have no OCR. Paste files into the message box when your browser
        supports it.
      </p>
    </div>
  );
}