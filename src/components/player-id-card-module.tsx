import { useEffect, useState } from "react";
import { Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { signedUrl } from "@/lib/files";
import { PlayerIdCard, PlayerIdCardPrintDialog, type PlayerIdCardData } from "./player-id-card";

type PlayerCard = PlayerIdCardData & { ageGroupId: string | null };

function errorText(error: unknown) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "Daftar kartu pemain gagal dimuat.";
}

export function PlayerIdCardModule() {
  const [players, setPlayers] = useState<PlayerCard[]>([]);
  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [printPlayers, setPrintPlayers] = useState<PlayerIdCardData[]>([]);
  const [printOpen, setPrintOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError("");
      const [playerResult, groupResult, trainingGroupResult] = await Promise.all([
        supabase
          .from("players")
          .select("id,full_name,age_group_id,training_group_id,position,jersey_number,photo_path")
          .eq("status", "aktif")
          .order("full_name"),
        supabase.from("age_groups").select("id,name").order("sort_order"),
        supabase.from("training_groups").select("id,name").order("name"),
      ]);
      const error = playerResult.error ?? groupResult.error ?? trainingGroupResult.error;
      if (cancelled) return;
      if (error) {
        setLoadError(errorText(error));
        setLoading(false);
        return;
      }

      const groupRows = groupResult.data ?? [];
      const trainingGroups = new Map(
        (trainingGroupResult.data ?? []).map((group) => [group.id, group.name]),
      );
      const photoEntries = await Promise.all(
        (playerResult.data ?? []).map(async (player) => {
          if (!player.photo_path) return [player.id, null] as const;
          return [player.id, await signedUrl(player.photo_path)] as const;
        }),
      );
      if (cancelled) return;
      const photos = new Map(photoEntries);
      const ageGroups = new Map(groupRows.map((group) => [group.id, group.name]));
      setGroups(groupRows);
      setPlayers(
        (playerResult.data ?? []).map((player) => ({
          id: player.id,
          fullName: player.full_name,
          ageGroupId: player.age_group_id,
          ageGroupName: ageGroups.get(player.age_group_id ?? "") ?? "Belum ditentukan",
          trainingGroupName: player.training_group_id
            ? (trainingGroups.get(player.training_group_id) ?? null)
            : null,
          position: player.position,
          jerseyNumber: player.jersey_number,
          photoUrl: photos.get(player.id) ?? null,
        })),
      );
      setLoading(false);
    })().catch((error: unknown) => {
      if (!cancelled) {
        setLoadError(errorText(error));
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [retry]);

  const normalizedSearch = search.trim().toLocaleLowerCase("id-ID");
  const visiblePlayers = players.filter((player) => {
    const matchesSearch =
      !normalizedSearch ||
      `${player.fullName} ${player.ageGroupName} ${player.trainingGroupName ?? ""} ${player.position} ${player.jerseyNumber ?? ""}`
        .toLocaleLowerCase("id-ID")
        .includes(normalizedSearch);
    return matchesSearch && (groupFilter === "all" || player.ageGroupId === groupFilter);
  });

  function openPrintDialog(cards: PlayerCard[]) {
    setPrintPlayers(cards);
    setPrintOpen(true);
  }

  return (
    <section className="space-y-5" aria-label="Modul ID Card Pemain">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">ID Card Pemain</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Kartu digital dengan QR untuk absensi latihan.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => openPrintDialog(visiblePlayers)}
          disabled={!visiblePlayers.length || loading || Boolean(loadError)}
        >
          <Printer className="size-4" />
          Cetak semua ({visiblePlayers.length})
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nama, kelompok, atau nomor punggung"
          aria-label="Cari kartu pemain"
        />
        <Select value={groupFilter} onValueChange={setGroupFilter}>
          <SelectTrigger aria-label="Saring kelompok umur">
            <SelectValue placeholder="Kelompok umur" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua kelompok</SelectItem>
            {groups.map((group) => (
              <SelectItem key={group.id} value={group.id}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loadError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-destructive">{loadError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setRetry((n) => n + 1)}>
            <RefreshCw className="size-4" />
            Coba lagi
          </Button>
        </div>
      ) : null}
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Memuat kartu pemain...
        </p>
      ) : null}
      {!loading && !loadError && players.length === 0 ? (
        <p className="border-y py-6 text-sm text-muted-foreground">
          Belum ada pemain aktif untuk dibuatkan kartu.
        </p>
      ) : null}
      {!loading && !loadError && players.length > 0 && visiblePlayers.length === 0 ? (
        <p className="border-y py-6 text-sm text-muted-foreground">
          Tidak ada kartu yang cocok dengan pencarian atau kelompok tersebut.
        </p>
      ) : null}

      <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
        {visiblePlayers.map((player) => (
          <section key={player.id} className="flex min-w-0 flex-col items-start gap-2">
            <PlayerIdCard player={player} />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openPrintDialog([player])}
            >
              <Printer className="size-4" />
              Cetak kartu
            </Button>
          </section>
        ))}
      </div>
      <PlayerIdCardPrintDialog
        players={printPlayers}
        open={printOpen}
        onOpenChange={setPrintOpen}
      />
    </section>
  );
}
