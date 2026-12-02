import WatchView from "@/components/WatchView";

export default function WatchPage({ params }: { params: { id: string } }) {
  return <WatchView movieId={Number(params.id)} />;
}
