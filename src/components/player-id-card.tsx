import { Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type PlayerIdCardData = {
  id: string;
  fullName: string;
  ageGroupName: string;
  trainingGroupName?: string | null;
  position: string;
  jerseyNumber: number | null;
  photoUrl: string | null;
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toLocaleUpperCase("id-ID");
}

export function PlayerIdCard({ player }: { player: PlayerIdCardData }) {
  return (
    <article className="player-id-card grid aspect-[1.586/1] w-full max-w-[26rem] grid-rows-[auto_1fr] gap-2 overflow-hidden rounded-md border-t-4 border-x border-b border-border border-t-primary bg-secondary p-3 text-secondary-foreground shadow-sm">
      <header className="flex min-w-0 items-center justify-between gap-2 border-b border-secondary-foreground/20 pb-2">
        <p className="truncate font-display text-sm font-bold uppercase">SSB Astro M.E Makassar</p>
        <span className="shrink-0 text-[9px] font-semibold uppercase">Kartu pemain</span>
      </header>
      <div className="grid min-h-0 grid-cols-[3.5rem_minmax(0,1fr)_4.75rem] items-center gap-2">
        <div className="grid aspect-[4/5] w-full place-items-center overflow-hidden rounded-sm border border-secondary-foreground/20 bg-background text-foreground">
          {player.photoUrl ? (
            <img
              src={player.photoUrl}
              alt={`Foto ${player.fullName}`}
              className="size-full object-cover"
            />
          ) : (
            <span className="font-display text-xl font-bold">{initials(player.fullName)}</span>
          )}
        </div>
        <div className="min-w-0 self-stretch py-1">
          <p className="line-clamp-2 font-display text-base font-bold leading-tight">
            {player.fullName}
          </p>
          <p className="mt-1 truncate text-[10px] font-semibold uppercase text-secondary-foreground/75">
            {player.ageGroupName}
            {player.trainingGroupName ? ` · ${player.trainingGroupName}` : ""}
          </p>
          <p className="mt-2 truncate text-xs">{player.position || "Posisi belum ditentukan"}</p>
          <p className="mt-1 font-display text-lg font-bold">
            {player.jerseyNumber !== null ? `#${player.jerseyNumber}` : "Tanpa nomor"}
          </p>
        </div>
        <div className="justify-self-end rounded-sm bg-white p-1.5">
          <QRCodeSVG
            value={`astro-player:${player.id}`}
            size={68}
            level="M"
            marginSize={1}
            aria-label={`QR kehadiran ${player.fullName}`}
          />
          <p className="mt-0.5 text-center text-[8px] font-semibold text-black">ABSENSI</p>
        </div>
      </div>
    </article>
  );
}

export function PlayerIdCardPrintDialog({
  players,
  open,
  onOpenChange,
}: {
  players: PlayerIdCardData[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="player-id-card-dialog max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader className="player-id-card-dialog-header flex-row items-center justify-between gap-4 pr-8 text-left">
          <div>
            <DialogTitle>Kartu ID Pemain</DialogTitle>
            <DialogDescription className="mt-1">
              {players.length} kartu siap dicetak.
            </DialogDescription>
          </div>
          <Button type="button" onClick={() => window.print()} disabled={!players.length}>
            <Printer className="size-4" />
            Cetak
          </Button>
        </DialogHeader>
        <div className="player-id-card-print-root grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {players.map((player) => (
            <PlayerIdCard key={player.id} player={player} />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
