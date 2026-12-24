import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Printer,
  Trophy,
  Users,
} from "lucide-react";
import { DataTable, type DataTableColumn, type DataTableFilter } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { checkFile, signedUrl, uploadPrivate } from "@/lib/files";
import { cleanupFeeProof } from "@/lib/files.functions";
import { ATTENDANCE_LABEL, FEE_STATUS_LABEL, bulan, jam, rupiah, tanggal } from "@/lib/format";
import { attendanceSummary } from "@/lib/rules";
import {
  PlayerIdCard,
  PlayerIdCardPrintDialog,
  type PlayerIdCardData,
} from "@/components/player-id-card";

type Child = Pick<
  Tables<"players">,
  | "id"
  | "full_name"
  | "age_group_id"
  | "training_group_id"
  | "position"
  | "jersey_number"
  | "status"
  | "photo_path"
  | "joined_at"
> & { age_group_name: string };
type TrainingSession = Pick<
  Tables<"training_sessions">,
  | "id"
  | "age_group_id"
  | "training_group_id"
  | "session_date"
  | "start_time"
  | "end_time"
  | "location"
  | "topic"
>;
type UpcomingMatch = Pick<
  Tables<"matches">,
  | "id"
  | "age_group_id"
  | "match_date"
  | "kickoff_time"
  | "type"
  | "competition"
  | "opponent"
  | "venue"
>;
type MatchLineup = Pick<
  Tables<"match_lineups">,
  "id" | "match_id" | "player_id" | "role" | "position" | "is_captain"
>;
type AttendanceRow = Pick<Tables<"attendance">, "id" | "player_id" | "session_id" | "status">;
type Assessment = Pick<
  Tables<"assessments">,
  "id" | "player_id" | "period" | "teknik" | "fisik" | "taktik" | "sikap" | "note"
>;
type Invoice = Pick<Tables<"fee_invoices">, "id" | "player_id" | "period" | "amount" | "status">;
type ParentData = {
  children: Child[];
  sessions: TrainingSession[];
  matches: UpcomingMatch[];
  matchLineups: MatchLineup[];
  attendance: AttendanceRow[];
  assessments: Assessment[];
  invoices: Invoice[];
};

const EMPTY_DATA: ParentData = {
  children: [],
  sessions: [],
  matches: [],
  matchLineups: [],
  attendance: [],
  assessments: [],
  invoices: [],
};

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toLocaleUpperCase("id-ID");
}

function localDay(value: string) {
  return new Date(`${value}T00:00:00`);
}

export function ParentModule({ parentId }: { parentId: string }) {
  const [data, setData] = useState<ParentData>(EMPTY_DATA);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [bankInfo, setBankInfo] = useState("");
  const [selectedChildId, setSelectedChildId] = useState("");
  const [invoiceChildFilter, setInvoiceChildFilter] = useState("all");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState("all");
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploadingInvoiceId, setUploadingInvoiceId] = useState("");
  const [printCardOpen, setPrintCardOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadErrors([]);
    const [relationResult, settingsResult] = await Promise.all([
      supabase.from("parent_players").select("player_id").eq("parent_id", parentId),
      supabase.from("site_settings").select("bank_info").eq("id", true).maybeSingle(),
    ]);
    setBankInfo(settingsResult.data?.bank_info ?? "");
    const errors: string[] = [];
    if (relationResult.error) {
      errors.push(`Tautan anak: ${errorText(relationResult.error, "gagal dimuat")}`);
      setLoadErrors(errors);
      setData(EMPTY_DATA);
      setLoading(false);
      return;
    }
    if (settingsResult.error) {
      errors.push(`Informasi rekening: ${errorText(settingsResult.error, "gagal dimuat")}`);
    }
    const playerIds = (relationResult.data ?? []).map((row) => row.player_id);
    if (playerIds.length === 0) {
      setData(EMPTY_DATA);
      setPhotoUrls({});
      setSelectedChildId("");
      setLoadErrors(errors);
      setLoading(false);
      return;
    }

    const playersResult = await supabase
      .from("players")
      .select(
        "id,full_name,age_group_id,training_group_id,position,jersey_number,status,photo_path,joined_at",
      )
      .in("id", playerIds)
      .order("full_name");
    if (playersResult.error) {
      errors.push(`Profil anak: ${errorText(playersResult.error, "gagal dimuat")}`);
      setLoadErrors(errors);
      setData(EMPTY_DATA);
      setLoading(false);
      return;
    }
    const playerRows = playersResult.data ?? [];
    const ageGroupIds = [
      ...new Set(playerRows.map((player) => player.age_group_id).filter(Boolean)),
    ] as string[];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const [
      groupResult,
      sessionResult,
      matchResult,
      attendanceResult,
      assessmentResult,
      invoiceResult,
      lineupResult,
    ] = await Promise.all([
      ageGroupIds.length
        ? supabase.from("age_groups").select("id,name").in("id", ageGroupIds)
        : Promise.resolve({ data: [], error: null }),
      ageGroupIds.length
        ? supabase
            .from("training_sessions")
            .select(
              "id,age_group_id,training_group_id,session_date,start_time,end_time,location,topic",
            )
            .in("age_group_id", ageGroupIds)
            .order("session_date", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      ageGroupIds.length
        ? supabase
            .from("matches")
            .select("id,age_group_id,match_date,kickoff_time,type,competition,opponent,venue")
            .in("age_group_id", ageGroupIds)
            .eq("status", "dijadwalkan")
            .gte("match_date", todayText)
            .order("match_date")
            .order("kickoff_time")
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("attendance")
        .select("id,player_id,session_id,status")
        .in("player_id", playerIds),
      supabase
        .from("assessments")
        .select("id,player_id,period,teknik,fisik,taktik,sikap,note")
        .in("player_id", playerIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("fee_invoices")
        .select("id,player_id,period,amount,status")
        .in("player_id", playerIds)
        .order("period", { ascending: false }),
      supabase
        .from("match_lineups")
        .select("id,match_id,player_id,role,position,is_captain")
        .in("player_id", playerIds),
    ]);

    const queryErrors = [
      [groupResult.error, "Kategori umur"],
      [sessionResult.error, "Jadwal latihan"],
      [matchResult.error, "Pertandingan"],
      [attendanceResult.error, "Absensi"],
      [assessmentResult.error, "Rapor"],
      [invoiceResult.error, "Tagihan SPP"],
      [lineupResult.error, "Susunan pemain"],
    ] as const;
    for (const [error, label] of queryErrors) {
      if (error) errors.push(`${label}: ${errorText(error, "gagal dimuat")}`);
    }
    const groupNames = new Map((groupResult.data ?? []).map((group) => [group.id, group.name]));
    const children: Child[] = playerRows.map((player) => ({
      ...player,
      age_group_name: groupNames.get(player.age_group_id ?? "") ?? "Belum ditentukan",
    }));
    const photoEntries = await Promise.all(
      children.map(async (child) => {
        if (!child.photo_path) return null;
        const url = await signedUrl(child.photo_path);
        return url ? ([child.id, url] as const) : null;
      }),
    );
    setPhotoUrls(Object.fromEntries(photoEntries.filter((entry) => entry !== null)));
    setData({
      children,
      sessions: (sessionResult.data ?? []) as TrainingSession[],
      matches: (matchResult.data ?? []) as UpcomingMatch[],
      matchLineups: (lineupResult.data ?? []) as MatchLineup[],
      attendance: (attendanceResult.data ?? []) as AttendanceRow[],
      assessments: (assessmentResult.data ?? []) as Assessment[],
      invoices: (invoiceResult.data ?? []) as Invoice[],
    });
    setSelectedChildId((current) =>
      children.some((child) => child.id === current) ? current : (children[0]?.id ?? ""),
    );
    setLoadErrors(errors);
    setLoading(false);
  }, [parentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadProof(invoice: Invoice, file: File) {
    const fileError = checkFile(file, true);
    if (fileError) {
      setNotice(fileError);
      return;
    }
    setNotice("");
    setUploadingInvoiceId(invoice.id);
    let path: string | null = null;
    try {
      path = await uploadPrivate(`fees/${invoice.id}`, "bukti", file);
      const { data: submitted, error } = await supabase.rpc("submit_fee_proof", {
        _invoice_id: invoice.id,
        _path: path,
      });
      if (error || submitted !== true) {
        await cleanupFeeProof({ data: { invoiceId: invoice.id, path } });
        setNotice("Bukti pembayaran gagal dikirim. Silakan coba kembali.");
      } else {
        setNotice("Bukti pembayaran berhasil dikirim dan menunggu verifikasi.");
      }
      await load();
    } catch (error) {
      if (path) {
        try {
          await cleanupFeeProof({ data: { invoiceId: invoice.id, path } });
        } catch {
          // Tetap tampilkan kegagalan utama jika pembersihan berkas juga gagal.
        }
      }
      setNotice(errorText(error, "Bukti pembayaran gagal dikirim."));
    } finally {
      setUploadingInvoiceId("");
    }
  }

  const selectedChild =
    data.children.find((child) => child.id === selectedChildId) ?? data.children[0];
  const selectedChildCard: PlayerIdCardData | null = selectedChild
    ? {
        id: selectedChild.id,
        fullName: selectedChild.full_name,
        ageGroupName: selectedChild.age_group_name,
        position: selectedChild.position,
        jerseyNumber: selectedChild.jersey_number,
        photoUrl: photoUrls[selectedChild.id] ?? null,
      }
    : null;
  const selectedMatches = selectedChild
    ? data.matches.filter((match) => match.age_group_id === selectedChild.age_group_id)
    : [];
  const selectedSessions = selectedChild
    ? data.sessions.filter(
        (session) =>
          session.age_group_id === selectedChild.age_group_id &&
          (!session.training_group_id ||
            session.training_group_id === selectedChild.training_group_id),
      )
    : [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcomingSessions = selectedSessions
    .filter((session) => localDay(session.session_date) >= today)
    .sort((first, second) => first.session_date.localeCompare(second.session_date));
  const pastSessions = selectedSessions
    .filter((session) => localDay(session.session_date) < today)
    .sort((first, second) => second.session_date.localeCompare(first.session_date));
  const childAttendance = selectedChild
    ? data.attendance.filter((row) => row.player_id === selectedChild.id)
    : [];
  const attendanceCutoff = new Date();
  attendanceCutoff.setHours(0, 0, 0, 0);
  const completedSessions = selectedChild
    ? selectedSessions.filter(
        (session) =>
          session.session_date >= selectedChild.joined_at &&
          localDay(session.session_date) < attendanceCutoff,
      )
    : [];
  const attendanceBySession = new Map(childAttendance.map((row) => [row.session_id, row.status]));
  const attendance = attendanceSummary(
    completedSessions.map((session) => attendanceBySession.get(session.id) ?? "belum_scan"),
  );
  const attendanceNotRecorded = completedSessions.filter(
    (session) => !attendanceBySession.has(session.id),
  ).length;
  const childAssessments = selectedChild
    ? data.assessments.filter((row) => row.player_id === selectedChild.id)
    : [];
  const childInvoices = selectedChild
    ? data.invoices.filter((invoice) => invoice.player_id === selectedChild.id)
    : [];
  const unpaidInvoices = childInvoices.filter((invoice) => invoice.status === "belum_bayar");
  const pendingInvoices = childInvoices.filter(
    (invoice) => invoice.status === "menunggu_verifikasi",
  );
  const unpaidTotal = unpaidInvoices.reduce((total, invoice) => total + invoice.amount, 0);
  const pendingTotal = pendingInvoices.reduce((total, invoice) => total + invoice.amount, 0);
  const invoiceColumns: DataTableColumn<Invoice>[] = [
    {
      id: "child",
      header: "Anak",
      cell: (invoice) =>
        data.children.find((child) => child.id === invoice.player_id)?.full_name ?? "Anak",
      sortValue: (invoice) =>
        data.children.find((child) => child.id === invoice.player_id)?.full_name ?? "",
    },
    {
      id: "period",
      header: "Periode",
      cell: (invoice) => bulan(invoice.period),
      sortValue: (invoice) => invoice.period,
    },
    {
      id: "amount",
      header: "Jumlah",
      cell: (invoice) => rupiah(invoice.amount),
      sortValue: (invoice) => invoice.amount,
    },
    {
      id: "status",
      header: "Status",
      cell: (invoice) => FEE_STATUS_LABEL[invoice.status] ?? invoice.status,
      sortValue: (invoice) => FEE_STATUS_LABEL[invoice.status] ?? invoice.status,
    },
    {
      id: "proof",
      header: "Bukti pembayaran",
      cell: (invoice) =>
        invoice.status === "lunas" ? (
          <span className="inline-flex items-center gap-1 text-sm text-primary">
            <CheckCircle2 className="size-4" />
            Lunas
          </span>
        ) : (
          uploadControl(invoice)
        ),
      className: "min-w-52",
    },
  ];
  const invoiceFilters: DataTableFilter<Invoice>[] = [
    {
      id: "player_id",
      label: "Anak",
      value: invoiceChildFilter,
      onChange: setInvoiceChildFilter,
      options: [
        { value: "all", label: "Semua anak" },
        ...data.children.map((child) => ({ value: child.id, label: child.full_name })),
      ],
    },
    {
      id: "status",
      label: "Status tagihan",
      value: invoiceStatusFilter,
      onChange: setInvoiceStatusFilter,
      options: [
        { value: "all", label: "Semua status" },
        ...Object.entries(FEE_STATUS_LABEL).map(([value, label]) => ({ value, label })),
      ],
    },
  ];

  function uploadControl(invoice: Invoice) {
    return (
      <label className="grid max-w-56 gap-1 text-xs text-muted-foreground">
        {uploadingInvoiceId === invoice.id ? "Mengunggah bukti..." : "Unggah bukti (gambar/PDF)"}
        <Input
          type="file"
          accept="image/*,application/pdf"
          disabled={Boolean(uploadingInvoiceId)}
          aria-label={`Unggah bukti pembayaran ${bulan(invoice.period)}`}
          onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            await uploadProof(invoice, file);
            input.value = "";
          }}
        />
      </label>
    );
  }

  const renderSession = (session: TrainingSession) => (
    <li
      key={session.id}
      className="flex flex-col gap-1 border-b py-3 last:border-0 sm:flex-row sm:items-start sm:justify-between"
    >
      <div>
        <p className="font-medium">{session.topic || "Latihan"}</p>
        <p className="text-sm text-muted-foreground">
          {tanggal(session.session_date, "EEEE, d MMM yyyy")} ·{" "}
          {session.location || "Lokasi belum ditentukan"}
        </p>
      </div>
      <p className="shrink-0 text-sm tabular-nums">
        {jam(session.start_time)}–{jam(session.end_time)}
      </p>
    </li>
  );

  return (
    <div className="space-y-5">
      {selectedChildCard ? (
        <PlayerIdCardPrintDialog
          players={[selectedChildCard]}
          open={printCardOpen}
          onOpenChange={setPrintCardOpen}
        />
      ) : null}
      {loadErrors.length ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
        >
          <p className="font-semibold">Sebagian data belum dapat dimuat</p>
          <ul className="mt-1 list-inside list-disc">
            {loadErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
          {notice}
        </p>
      ) : null}
      {data.children.length > 1 ? (
        <label className="flex max-w-sm items-center gap-3 text-sm font-medium">
          Anak
          <select
            value={selectedChild?.id ?? ""}
            onChange={(event) => setSelectedChildId(event.target.value)}
            className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3"
          >
            {data.children.map((child) => (
              <option key={child.id} value={child.id}>
                {child.full_name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {loading ? <p className="text-sm text-muted-foreground">Memuat data anak...</p> : null}
      {!loading && data.children.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Belum ada pemain yang tertaut ke akun ini. Hubungi admin untuk menautkan data anak.
          </CardContent>
        </Card>
      ) : null}

      <Tabs defaultValue="ringkasan" className="space-y-5">
        <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="ringkasan">Ringkasan</TabsTrigger>
          <TabsTrigger value="jadwal">Jadwal</TabsTrigger>
          <TabsTrigger value="perkembangan">Absensi &amp; Rapor</TabsTrigger>
          <TabsTrigger value="spp">SPP</TabsTrigger>
        </TabsList>

        <TabsContent value="ringkasan" className="space-y-5">
          {selectedChild ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="size-5 text-primary" />
                    Profil anak
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  {photoUrls[selectedChild.id] ? (
                    <img
                      src={photoUrls[selectedChild.id]}
                      alt={`Foto ${selectedChild.full_name}`}
                      className="size-20 rounded-full border object-cover"
                    />
                  ) : (
                    <div
                      aria-label={`Inisial ${initials(selectedChild.full_name)}`}
                      className="grid size-20 shrink-0 place-items-center rounded-full border bg-muted font-display text-2xl font-semibold text-primary"
                    >
                      {initials(selectedChild.full_name)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-semibold">
                        {selectedChild.full_name}
                      </h2>
                      <span className="rounded-sm bg-muted px-2 py-1 text-xs">
                        {selectedChild.status === "aktif" ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedChild.age_group_name} ·{" "}
                      {selectedChild.position || "Posisi belum ditentukan"}
                      {selectedChild.jersey_number ? ` · No. ${selectedChild.jersey_number}` : ""}
                    </p>
                  </div>
                  {selectedChild.status === "aktif" && selectedChildCard ? (
                    <div className="w-full space-y-2 border-t pt-4 sm:w-auto sm:max-w-[26rem] sm:shrink-0 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                      <PlayerIdCard player={selectedChildCard} />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPrintCardOpen(true)}
                      >
                        <Printer className="size-4" />
                        Cetak kartu
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Kehadiran</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">
                      {attendance.persenHadir}%
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {attendance.hadir} hadir dari {attendance.total} pertemuan
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Tunggakan SPP</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums">
                      {rupiah(unpaidTotal)}
                    </p>
                    <p className="text-xs text-muted-foreground">{unpaidInvoices.length} tagihan</p>
                    {pendingInvoices.length ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Menunggu verifikasi: {rupiah(pendingTotal)} · {pendingInvoices.length}{" "}
                        tagihan
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Pertandingan berikutnya</p>
                    {selectedMatches[0] ? (
                      <>
                        <p className="mt-1 font-semibold">vs {selectedMatches[0].opponent}</p>
                        <p className="text-xs text-muted-foreground">
                          {tanggal(selectedMatches[0].match_date, "d MMM yyyy")} ·{" "}
                          {jam(selectedMatches[0].kickoff_time)}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 text-sm">Belum ada jadwal</p>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          ) : !loading ? (
            <p className="text-sm text-muted-foreground">
              Ringkasan anak akan tampil setelah data tertaut.
            </p>
          ) : null}
        </TabsContent>

        <TabsContent value="jadwal" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="size-5 text-primary" />
                Pertandingan mendatang
              </CardTitle>
            </CardHeader>
            <CardContent>
              {selectedMatches.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {selectedMatches.map((match) => {
                    const lineup = data.matchLineups.find(
                      (row) => row.match_id === match.id && row.player_id === selectedChild?.id,
                    );
                    return (
                      <article key={match.id} className="border-l-2 border-primary pl-4">
                        <p className="font-semibold">SSB Astro M.E · {match.opponent}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {tanggal(match.match_date, "EEEE, d MMM yyyy")} ·{" "}
                          {jam(match.kickoff_time)} · {match.venue || "Tempat belum ditentukan"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {match.type === "resmi" ? "Resmi" : "Uji coba"}
                          {match.competition ? ` · ${match.competition}` : ""}
                        </p>
                        <p className="mt-2 text-sm">
                          {lineup
                            ? `${lineup.role === "inti" ? "Pemain inti" : "Cadangan"}${lineup.position ? ` · ${lineup.position}` : ""}${lineup.is_captain ? " · Kapten" : ""}`
                            : "Belum masuk susunan tim"}
                        </p>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Belum ada pertandingan mendatang untuk kelompok umur anak.
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="size-5 text-primary" />
                Jadwal latihan
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <section>
                <h3 className="font-semibold">Mendatang</h3>
                {upcomingSessions.length ? (
                  <ul className="mt-2">{upcomingSessions.map(renderSession)}</ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Belum ada jadwal latihan mendatang.
                  </p>
                )}
              </section>
              <section>
                <h3 className="font-semibold">Riwayat</h3>
                {pastSessions.length ? (
                  <ul className="mt-2">{pastSessions.map(renderSession)}</ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">Belum ada riwayat latihan.</p>
                )}
              </section>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="perkembangan" className="space-y-5">
          {selectedChild ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ClipboardCheck className="size-5 text-primary" />
                    Rekap absensi · {selectedChild.full_name}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {attendance.total ? (
                    <>
                      <p className="text-3xl font-semibold tabular-nums">
                        {attendance.persenHadir}%
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {ATTENDANCE_LABEL.hadir} {attendance.hadir}/{attendance.total} ·{" "}
                        {ATTENDANCE_LABEL.izin} {attendance.izin} · {ATTENDANCE_LABEL.sakit}{" "}
                        {attendance.sakit} · {ATTENDANCE_LABEL.alpa} {attendance.alpa} · Belum
                        tercatat {attendanceNotRecorded}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Belum ada data absensi untuk anak ini.
                    </p>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Rapor perkembangan</CardTitle>
                </CardHeader>
                <CardContent>
                  {childAssessments.length ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {childAssessments.map((row) => {
                        const average = (row.teknik + row.fisik + row.taktik + row.sikap) / 4;
                        return (
                          <article key={row.id} className="border-t-2 border-primary pt-3">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <p className="font-semibold">{selectedChild.full_name}</p>
                                <p className="text-sm text-muted-foreground">{row.period}</p>
                              </div>
                              <span className="rounded-sm bg-muted px-2 py-1 text-sm font-semibold tabular-nums">
                                Rata-rata {average.toFixed(1)}
                              </span>
                            </div>
                            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                              <div>
                                <dt className="text-muted-foreground">Teknik</dt>
                                <dd>{row.teknik}</dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground">Fisik</dt>
                                <dd>{row.fisik}</dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground">Taktik</dt>
                                <dd>{row.taktik}</dd>
                              </div>
                              <div>
                                <dt className="text-muted-foreground">Sikap</dt>
                                <dd>{row.sikap}</dd>
                              </div>
                            </dl>
                            {row.note ? (
                              <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">
                                {row.note}
                              </p>
                            ) : (
                              <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">
                                Belum ada catatan pelatih.
                              </p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Belum ada rapor untuk anak ini.</p>
                  )}
                </CardContent>
              </Card>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Data perkembangan akan tampil setelah data anak dimuat.
            </p>
          )}
        </TabsContent>

        <TabsContent value="spp" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="size-5 text-primary" />
                Informasi pembayaran
              </CardTitle>
            </CardHeader>
            <CardContent>
              {bankInfo ? (
                <p className="whitespace-pre-line rounded-sm border bg-muted/40 p-4 text-sm">
                  {bankInfo}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Informasi rekening belum tersedia. Hubungi admin untuk metode pembayaran.
                </p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Tagihan SPP</CardTitle>
            </CardHeader>
            <CardContent>
              <DataTable
                rows={data.invoices}
                loading={loading}
                loadError={loadErrors.find((error) => error.startsWith("Tagihan SPP:")) ?? ""}
                onRetry={() => void load()}
                rowKey={(invoice) => invoice.id}
                columns={invoiceColumns}
                rowSearchText={(invoice) =>
                  `${data.children.find((child) => child.id === invoice.player_id)?.full_name ?? ""} ${invoice.period} ${invoice.amount} ${invoice.status}`
                }
                searchPlaceholder="Cari nama anak atau periode tagihan"
                filters={invoiceFilters}
                mobileCard={(invoice) => (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">
                          {data.children.find((child) => child.id === invoice.player_id)
                            ?.full_name ?? "Anak"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {bulan(invoice.period)} · {rupiah(invoice.amount)}
                        </p>
                      </div>
                      <span className="rounded-sm bg-muted px-2 py-1 text-xs">
                        {FEE_STATUS_LABEL[invoice.status] ?? invoice.status}
                      </span>
                    </div>
                    {invoice.status === "lunas" ? (
                      <p className="inline-flex items-center gap-1 text-sm text-primary">
                        <CheckCircle2 className="size-4" />
                        Lunas
                      </p>
                    ) : (
                      uploadControl(invoice)
                    )}
                  </div>
                )}
                emptyTitle="Belum ada tagihan SPP"
                emptyDescription="Tagihan untuk anak yang tertaut akan muncul di sini."
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
