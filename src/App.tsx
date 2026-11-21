import { Navigate, Route, Routes } from "react-router-dom";
import { TopBar } from "./components/TopBar";
import { DesignSystem } from "./routes/DesignSystem";
import { Canvas } from "./routes/Canvas";
import { SelectionProvider } from "./state/selection";
import { NoticeHost } from "./state/notice";

export default function App() {
  return (
    <SelectionProvider>
      <div className="h-screen w-screen relative overflow-hidden">
        <TopBar />
        <main className="h-full">
          <Routes>
            <Route path="/" element={<Navigate to="/canvas" replace />} />
            <Route path="/canvas" element={<Canvas />} />
            <Route path="/design-system" element={<DesignSystem />} />
          </Routes>
        </main>
      </div>
      <NoticeHost />
    </SelectionProvider>
  );
}
