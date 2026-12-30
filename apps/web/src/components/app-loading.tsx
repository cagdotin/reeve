import { Spinner } from "@reeve/ui/components/spinner";
import { WindowDragArea } from "@/components/window-drag-area";

export const AppLoading = () => (
  <div className="flex h-svh items-center justify-center">
    <WindowDragArea />
    <Spinner />
  </div>
);
