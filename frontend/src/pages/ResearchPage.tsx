import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  researchApi,
  type ExperimentConfig,
  type ResearchDataset,
  type ResearchDocument,
  type ResearchResults as Results,
  type ResearchRun,
  type ScoreInput,
  type StartResearchRun,
} from "../api/researchApi";
import "./subjects.css";
import "./admin-pages.css";
import { Button } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
import { ResearchDatasetWorkspace } from "../components/research/ResearchDatasetWorkspace";
import { ResearchDatasetEditor } from "../components/research/ResearchDatasetEditor";
import { ResearchRunPanel } from "../components/research/ResearchRunPanel";
import { ResearchResults } from "../components/research/ResearchResults";
import { ResearchReviewPanel } from "../components/research/ResearchReviewPanel";
import { RetrievalComparisonPanel } from "../components/research/RetrievalComparisonPanel";
import { saveBlob } from "../utils/format";
function message(failure: unknown) {
  return failure instanceof Error
    ? failure.message
    : "Không tải được dữ liệu nghiên cứu.";
}
export function ResearchPage() {
  const [params, setParams] = useSearchParams();
  const datasetId = params.get("dataset") ?? "";
  const runId = params.get("run") ?? "";
  const currentSelection = useRef({ datasetId, runId });
  currentSelection.current = { datasetId, runId };
  const [documents, setDocuments] = useState<ResearchDocument[]>([]);
  const [configs, setConfigs] = useState<ExperimentConfig[]>([]);
  const [datasets, setDatasets] = useState<ResearchDataset[]>([]);
  const [dataset, setDataset] = useState<ResearchDataset | null>(null);
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [run, setRun] = useState<ResearchRun | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [runLoading, setRunLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [datasetError, setDatasetError] = useState("");
  const [runError, setRunError] = useState("");
  const [retry, setRetry] = useState(0);
  const [datasetRetry, setDatasetRetry] = useState(0);
  const [runRetry, setRunRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    void Promise.all([
      researchApi.documents(),
      researchApi.configs(),
      researchApi.datasets(),
    ])
      .then(([nextDocuments, nextConfigs, nextDatasets]) => {
        if (!alive) return;
        setDocuments(nextDocuments);
        setConfigs(nextConfigs);
        setDatasets(nextDatasets);
      })
      .catch((failure: unknown) => {
        if (alive) setError(message(failure));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [retry]);
  useEffect(() => {
    if (loading || error || datasetId || runId || !datasets.length) return;
    setParams({ dataset: datasets[0].id }, { replace: true });
  }, [loading, error, datasetId, runId, datasets, setParams]);
  useEffect(() => {
    if (!datasetId || loading || error) {
      if (!datasetId) setDataset(null);
      return;
    }
    let alive = true;
    setDataset(null);
    setDatasetLoading(true);
    setDatasetError("");
    setDirty(false);
    setRuns([]);
    void Promise.all([
      researchApi.dataset(datasetId),
      researchApi.runs(datasetId),
    ])
      .then(([nextDataset, nextRuns]) => {
        if (!alive) return;
        setDataset(nextDataset);
        setRuns(nextRuns);
        setDatasets((items) =>
          items.some((item) => item.id === nextDataset.id)
            ? items.map((item) =>
                item.id === nextDataset.id ? nextDataset : item,
              )
            : [...items, nextDataset],
        );
      })
      .catch((failure: unknown) => {
        if (alive) setDatasetError(message(failure));
      })
      .finally(() => {
        if (alive) setDatasetLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [datasetId, loading, error, datasetRetry]);
  useEffect(() => {
    setRun(null);
    setResults(null);
    setRunError("");
    if (!runId || loading || error) {
      setRunLoading(false);
      return;
    }
    let alive = true;
    let timer: number | undefined;
    const controller = new AbortController();
    setRunLoading(true);
    async function poll() {
      try {
        const next = await researchApi.run(runId, controller.signal);
        if (!alive) return;
        if (!datasetId) {
          setParams(
            { dataset: next.dataset_id, run: runId },
            { replace: true },
          );
          return;
        }
        if (next.dataset_id !== datasetId)
          throw new Error(
            "Lượt đánh giá không thuộc bộ dữ liệu đang chọn. Hãy chọn lại từ lịch sử.",
          );
        setRun(next);
        setRuns((items) => [
          next,
          ...items.filter((item) => item.id !== next.id),
        ]);
        if (next.status === "COMPLETED") {
          const nextResults = await researchApi.results(
            runId,
            controller.signal,
          );
          if (alive) setResults(nextResults);
        } else if (next.status === "PENDING" || next.status === "RUNNING")
          timer = window.setTimeout(() => void poll(), 2000);
      } catch (failure) {
        if (alive) setRunError(message(failure));
      } finally {
        if (alive) setRunLoading(false);
      }
    }
    void poll();
    return () => {
      alive = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [runId, datasetId, loading, error, runRetry, setParams]);
  useEffect(() => {
    if (runId || !datasetId || datasetLoading) return;
    const active = runs.find(
      (item) => item.status === "PENDING" || item.status === "RUNNING",
    );
    if (active)
      setParams({ dataset: datasetId, run: active.id }, { replace: true });
  }, [runId, datasetId, datasetLoading, runs, setParams]);
  function updateDataset(next: ResearchDataset) {
    setDataset(next);
    setDirty(false);
    setDatasets((items) =>
      items.map((item) => (item.id === next.id ? next : item)),
    );
  }
  async function mutateDataset(action: () => Promise<ResearchDataset>) {
    setBusy(true);
    try {
      const next = await action();
      if (currentSelection.current.datasetId === next.id) updateDataset(next);
    } finally {
      setBusy(false);
    }
  }
  async function createDataset(input: {
    name: string;
    document_ids: string[];
  }) {
    setBusy(true);
    try {
      const next = await researchApi.createDataset(input);
      setDatasets((items) => [...items, next]);
      setParams({ dataset: next.id });
    } finally {
      setBusy(false);
    }
  }
  async function startRun(input: StartResearchRun) {
    const next = await researchApi.startRun(input);
    setRuns((items) => [next, ...items]);
    setParams({ dataset: next.dataset_id, run: next.id });
    return next;
  }
  async function saveScore(questionId: string, input: ScoreInput) {
    const next = await researchApi.saveScore(runId, questionId, input);
    if (currentSelection.current.runId === next.run.id) setResults(next);
    return next;
  }
  return (
    <div className="research-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">ĐÁNH GIÁ HỆ THỐNG</p>
          <h1>
            <span className="subject-hl">Nghiên cứu RAG</span>
          </h1>
          <p className="subject-hero-lead">
            Chuẩn bị câu hỏi, so sánh truy xuất và kiểm chứng câu trả lời trên
            bản chụp dữ liệu riêng cho từng thử nghiệm.
          </p>
        </div>
        <div className="ops-hero-side">
          {!loading && !error && (
            <dl className="subject-tally">
              <div>
                <dt>Bộ dữ liệu</dt>
                <dd>
                  <CountUp value={datasets.length} />
                </dd>
              </div>
              <div>
                <dt>Câu hỏi</dt>
                <dd>
                  {dataset ? <CountUp value={dataset.questions.length} /> : "–"}
                </dd>
              </div>
            </dl>
          )}
          <Button
            variant="outline"
            disabled={busy || dirty || loading}
            onClick={() => setRetry(retry + 1)}
          >
            Tải lại danh sách
          </Button>
        </div>
      </header>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorNotice message={error} retry={() => setRetry(retry + 1)} />
      ) : (
        <>
          <ResearchDatasetWorkspace
            datasets={datasets}
            dataset={dataset}
            documents={documents}
            disabled={busy || datasetLoading}
            dirty={dirty}
            onSelect={(id) => {
              setDirty(false);
              setParams(id ? { dataset: id } : {});
            }}
            onCreate={createDataset}
          />
          {datasetLoading ? (
            <Loading label="Đang tải bộ dữ liệu…" />
          ) : datasetError ? (
            <ErrorNotice
              message={datasetError}
              retry={() => setDatasetRetry(datasetRetry + 1)}
            />
          ) : (
            dataset && (
              <>
                <ResearchDatasetEditor
                  key={`editor-${dataset.id}`}
                  dataset={dataset}
                  documents={documents}
                  busy={busy}
                  onDirtyChange={setDirty}
                  onSave={(questions, revision) =>
                    mutateDataset(() =>
                      researchApi.saveQuestions(
                        dataset.id,
                        questions,
                        revision,
                      ),
                    )
                  }
                  onImport={(file, revision) =>
                    mutateDataset(() =>
                      researchApi.importQuestions(dataset.id, file, revision),
                    )
                  }
                  onValidate={() =>
                    mutateDataset(() => researchApi.validate(dataset.id))
                  }
                  onDownload={async () =>
                    saveBlob(
                      await researchApi.questionsCsv(dataset.id),
                      `${dataset.name}.csv`,
                    )
                  }
                  onDownloadXlsx={async () =>
                    saveBlob(
                      await researchApi.questionsXlsx(dataset.id),
                      `${dataset.name}.xlsx`,
                    )
                  }
                />
                <ResearchReviewPanel
                  key={`review-${dataset.id}`}
                  dataset={dataset}
                  dirty={dirty || busy}
                  onReloadDataset={() => setDatasetRetry((value) => value + 1)}
                />
                <ResearchRunPanel
                  key={`runs-${dataset.id}`}
                  dataset={dataset}
                  configs={configs}
                  runs={runs}
                  selectedRun={run}
                  busy={busy}
                  dirty={dirty}
                  onStart={startRun}
                  onSelect={(id) =>
                    setParams({
                      dataset: dataset.id,
                      ...(id ? { run: id } : {}),
                    })
                  }
                />
              </>
            )
          )}
          {runError && (
            <ErrorNotice
              message={runError}
              retry={() => setRunRetry(runRetry + 1)}
            />
          )}
          {runLoading && <Loading label="Đang tải lượt đánh giá…" />}
          {results && (
            <ResearchResults
              key={results.run.id}
              results={results}
              onSaveScore={saveScore}
            />
          )}
          {!dataset && !datasetLoading && !datasetError && !runId && (
            <EmptyState
              art="chart"
              title="Chọn hoặc tạo bộ dữ liệu"
              description="Chọn các PDF sẵn sàng rồi thêm câu hỏi có tham chiếu đã được kiểm chứng để bắt đầu."
            />
          )}
          <RetrievalComparisonPanel />
        </>
      )}
    </div>
  );
}
