import PageStatus from "../components/PageStatus";

export default function Loading() {
  return (
    <PageStatus
      variant="loading"
      title="Loading FlowStudy"
      message="Preparing your workspace…"
      fillViewport
    />
  );
}
