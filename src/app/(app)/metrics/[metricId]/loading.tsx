import { Card } from "@/ui/Card";

// The shape of the Overview: a card with a title row and the chart. The tabs share this file, so it is
// no taller than the Overview or Settings: a page that shrinks as it finishes loading moves the tabs
// from under the pointer when it is scrolled down (#351). A short list of logs still does (#375).
const MetricDetailLoading = () => {
  return (
    <Card>
      <div className="flex flex-col gap-4">
        <div className="skeleton h-9 w-40" />
        <div className="skeleton h-80" />
      </div>
    </Card>
  );
};

export default MetricDetailLoading;
