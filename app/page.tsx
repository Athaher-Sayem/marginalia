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

export default function Page() {
  return (
    <main className="shell">
      <header className="masthead">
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
          <strong>Unsupervised Machine Learning</strong>, with the passages they came from.
        </p>

        <AskPanel examples={EXAMPLES} />
      </section>
    </main>
  );
}
