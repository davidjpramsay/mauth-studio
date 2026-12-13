import { LoaderCircle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RecoveryStart({ blocked, onRetry, onContinue }: { blocked: boolean; onRetry: () => void; onContinue: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-center text-foreground">
      {blocked ? (
        <section className="max-w-md space-y-4">
          <h1 className="text-xl font-semibold">Could not restore the workspace</h1>
          <p role="alert" className="text-sm leading-6 text-muted-foreground">
            Mauth could not read all the local recovery data. Your backups are unchanged. If you continue, some tabs may be missing. Save
            changes to a file before quitting.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={onRetry}>
              <RotateCw /> Retry
            </Button>
            <Button variant="outline" onClick={onContinue}>
              Continue without disk backup
            </Button>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          <h1 className="text-xl font-semibold">Mauth Studio</h1>
          <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" /> Restoring workspace...
          </p>
        </div>
      )}
    </main>
  );
}
