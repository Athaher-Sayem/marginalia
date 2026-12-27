import { AskPanel } from "@/components/AskPanel";

const EXAMPLES = [
  {
    question: "What is supervised learning?",
    answer:
      "A model learns from labelled data, where every input already carries a known correct output.",
  },
  {
    question: "What is the difference between classification and regression?",
    answer: "Classification predicts a category; regression predicts a continuous value.",
  },
  {
    question: "What is clustering?",
    answer: "It groups unlabelled points by similarity, with no categories given in advance.",
  },
];

function DocumentIcon() {
  return (
    <svg
      className="doc-icon"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 1.75h5L12.5 5v9.25H4z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M9 1.75V5h3.5" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
}

export default function Page() {
  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="Marginalia, home">
          Marginalia<span className="wordmark-dot">.</span>
        </a>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">
          Ask the <em>notes</em>.
        </h1>
        <p className="lede">
          Two PDFs, one quiet place to ask. Answers come from{" "}
          <strong>Supervised Machine Learning</strong> and{" "}
          <strong>Unsupervised Machine Learning</strong>, with the passages they came from. Or
          bring your own PDF.
        </p>
        <p className="doc-count">
          <DocumentIcon />
          2 documents indexed
        </p>
      </section>

      <AskPanel examples={EXAMPLES} />
    </main>
  );
}
