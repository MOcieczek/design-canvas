import { Navigate, Route, Routes } from "react-router-dom";
import { TopBar } from "./components/TopBar";
import { DesignSystem } from "./routes/DesignSystem";
import { Canvas } from "./routes/Canvas";
import { SelectionProvider } from "./state/selection";

export default function App() {
  return (
    <SelectionProvider>
      <div className="h-screen w-screen flex flex-col overflow-hidden">
        <TopBar />
        <main className="flex-1 min-h-0">
          <Routes>
            <Route path="/" element={<Navigate to="/canvas" replace />} />
            <Route path="/canvas" element={<Canvas />} />
            <Route path="/design-system" element={<DesignSystem />} />
          </Routes>
        </main>
      </div>
    </SelectionProvider>
  );
}
