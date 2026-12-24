const MetricDetailLoading = () => {
  return (
    <div className="flex flex-col gap-4">
      <div className="skeleton h-12" />
      <div className="skeleton h-48" />
      <div className="skeleton h-96" />
    </div>
  );
};

export default MetricDetailLoading;
