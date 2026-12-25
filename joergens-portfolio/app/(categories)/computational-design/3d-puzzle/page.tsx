import dynamic from "next/dynamic";
import ProjectPage from "@/components/site/ProjectPage";

const PuzzleViewer = dynamic(() => import("@/components/puzzle/PuzzleViewer"), {
  ssr: false,
  loading: () => <div style={{ height: "calc(min(60vh, 620px) + 110px)" }} />,
});

export const metadata = { title: "3D Puzzle · Jacob Joergens" };

export default function Page() {
  return <ProjectPage category="computational-design" slug="3d-puzzle" lead={<PuzzleViewer />} />;
}
