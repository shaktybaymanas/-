"""Compare TF-IDF + Logistic Regression with multilingual sentence embeddings.

STATUS: prepared, NOT RUN. The run needs internet access (the NHTSA archive and the
Hugging Face models) and about 2 GB of extra packages, which were unavailable when
this script was written. The numbers on the "О модели" page come from train_diagnosis.py
and experiments/evaluate_ru_kk.py, not from this script.

How to run on a computer with internet:

    python -m pip install -r requirements.txt scikit-learn threadpoolctl sentence-transformers
    python train_diagnosis.py --skip-forest          # downloads nhtsa-2020-2024.zip once
    python experiments/compare_embeddings.py --archive nhtsa-2020-2024.zip

What it measures for every model:
  * macro-F1 and accuracy on the English NHTSA test split (same split as the shipped model);
  * top-1 accuracy on the 42 hand-written Russian and Kazakh phrases in ru_kk_eval.json,
    WITHOUT the RU/KZ→EN phrase dictionary. Multilingual embeddings should understand
    these phrases directly, which is the reason to try them.
The results are written to experiments/embeddings_results.json.
"""

import argparse
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import numpy as np  # noqa: E402
from sklearn.feature_extraction.text import TfidfVectorizer  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402
from sklearn.metrics import accuracy_score, f1_score  # noqa: E402

from diagnosis import WORDS  # noqa: E402
from train_diagnosis import SEED, STOP_WORDS, collect_examples  # noqa: E402

MODELS = {
    # name: (Hugging Face id, prefix required by the model card)
    "multilingual-e5-small": ("intfloat/multilingual-e5-small", "query: "),
    "LaBSE": ("sentence-transformers/LaBSE", ""),
}


def load_phrases():
    items = json.loads((ROOT / "experiments" / "ru_kk_eval.json").read_text(encoding="utf-8"))["items"]
    return [item["text"] for item in items], [item["label"] for item in items], [item["language"] for item in items]


def by_language(predicted, labels, languages):
    scores = {}
    for language in sorted(set(languages)):
        index = [i for i, value in enumerate(languages) if value == language]
        scores[language] = round(float(np.mean([predicted[i] == labels[i] for i in index])), 4)
    return scores


def run_tfidf(train, test, phrases):
    vectorizer = TfidfVectorizer(token_pattern=WORDS.pattern, stop_words=STOP_WORDS, ngram_range=(1, 2),
                                 sublinear_tf=True, min_df=4, max_features=14000)
    learner = LogisticRegression(C=5, max_iter=240, random_state=SEED)
    started = time.perf_counter()
    learner.fit(vectorizer.fit_transform([row[3] for row in train]), [row[1] for row in train])
    predicted = learner.predict(vectorizer.transform([row[3] for row in test]))
    # Raw RU/KZ text: TF-IDF trained on English has no matching features, which is the point of the comparison.
    phrase_predicted = learner.predict(vectorizer.transform(phrases[0]))
    return predicted, phrase_predicted, time.perf_counter() - started


def run_embeddings(model_id, prefix, train, test, phrases):
    from sentence_transformers import SentenceTransformer

    encoder = SentenceTransformer(model_id)
    started = time.perf_counter()

    def encode(texts):
        return encoder.encode([prefix + text for text in texts], batch_size=64, normalize_embeddings=True,
                              show_progress_bar=True)

    learner = LogisticRegression(C=2, max_iter=1000, random_state=SEED)
    learner.fit(encode([row[3] for row in train]), [row[1] for row in train])
    predicted = learner.predict(encode([row[3] for row in test]))
    phrase_predicted = learner.predict(encode(phrases[0]))
    return predicted, phrase_predicted, time.perf_counter() - started


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--archive", type=Path, default=ROOT / "nhtsa-2020-2024.zip")
    parser.add_argument("--models", nargs="*", default=list(MODELS), choices=list(MODELS))
    args = parser.parse_args()
    samples = collect_examples(args.archive)
    train, test = samples["train"], samples["test"]
    test_labels = [row[1] for row in test]
    phrases = load_phrases()
    runs = {"tfidf_logreg": lambda: run_tfidf(train, test, phrases)}
    for name in args.models:
        model_id, prefix = MODELS[name]
        runs[name] = lambda model_id=model_id, prefix=prefix: run_embeddings(model_id, prefix, train, test, phrases)
    results = {}
    for name, run in runs.items():
        predicted, phrase_predicted, seconds = run()
        results[name] = {
            "test_accuracy": round(float(accuracy_score(test_labels, predicted)), 4),
            "test_macro_f1": round(float(f1_score(test_labels, predicted, average="macro")), 4),
            "ru_kk_top1": by_language(list(phrase_predicted), phrases[1], phrases[2]),
            "seconds": round(seconds, 1),
        }
        print(name, results[name], flush=True)
    output = ROOT / "experiments" / "embeddings_results.json"
    output.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("saved", output)


if __name__ == "__main__":
    main()
