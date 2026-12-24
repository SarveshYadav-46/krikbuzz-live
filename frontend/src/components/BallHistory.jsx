import CommentaryPanel from "./dashboard/CommentaryPanel";

export default function BallHistory({ balls = [] }) {
  return <CommentaryPanel balls={balls} className="max-h-[540px]" />;
}
