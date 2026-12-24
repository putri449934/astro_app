import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  Home,
  IdCard,
  Menu,
  Newspaper,
  Plus,
  Trophy,
  UserRound,
  UserCog,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { PageHero, SiteLayout } from "@/components/site-layout";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { ACCOUNT_STATUS_LABEL, ROLE_LABEL, rupiah, tanggal } from "@/lib/format";
import { suggestAgeGroup } from "@/lib/rules";
import { acceptPpdb, createAccount, revokeRole, updateAccount } from "@/lib/admin.functions";
import { signedUrl } from "@/lib/files";
import { MatchModule } from "@/components/match-module";
import { CoachModule } from "@/components/coach-module";
import { ParentModule } from "@/components/parent-module";
import { ParentAdminModule } from "@/components/parent-admin-module";
import { FeeAdminModule } from "@/components/fee-admin-module";
import { PaymentGatewayModule } from "@/components/payment-gateway-module";
import { AssessmentModule } from "@/components/assessment-module";
import { AdminContentModule } from "@/components/admin-content-module";
import { AttendanceModule } from "@/components/attendance-module";
import { PlayerIdCardModule } from "@/components/player-id-card-module";
import { PpdbAdminModule, type PpdbApplication } from "@/components/ppdb-admin-module";
import { PlayerAdminModule, TrainingModule } from "@/components/workspace-modules";

type WorkspaceNavItem = { value: string; label: string; icon: LucideIcon };

const ADMIN_NAV: WorkspaceNavItem[] = [
  { value: "ringkasan", label: "Ringkasan", icon: Home },
  { value: "pertandingan", label: "Pertandingan", icon: Trophy },
  { value: "ppdb", label: "PPDB", icon: ClipboardCheck },
  { value: "akun", label: "Akun", icon: UserCog },
  { value: "pemain", label: "Pemain", icon: Users },
  { value: "kartu_pemain", label: "ID Card", icon: IdCard },
  { value: "pelatih", label: "Pelatih", icon: UserRound },
  { value: "orang_tua", label: "Orang Tua", icon: UsersRound },
  { value: "konten", label: "Konten", icon: Newspaper },
  { value: "jadwal", label: "Jadwal", icon: CalendarDays },
  { value: "absensi", label: "Absensi", icon: ClipboardCheck },
  { value: "rapor", label: "Rapor", icon: Users },
  { value: "spp", label: "SPP", icon: CreditCard },
  { value: "gateway", label: "Pembayaran digital", icon: CreditCard },
];

const COACH_NAV: WorkspaceNavItem[] = [
  { value: "jadwal", label: "Jadwal", icon: CalendarDays },
  { value: "pertandingan", label: "Pertandingan", icon: Trophy },
  { value: "absensi", label: "Absensi", icon: ClipboardCheck },
  { value: "rapor", label: "Rapor", icon: Users },
];

const WORKSPACE_DESCRIPTIONS: Record<string, string> = {
  ringkasan: "Pantau hal yang membutuhkan tindak lanjut hari ini.",
  pertandingan: "Kelola jadwal, hasil, dan susunan pemain pertandingan.",
  ppdb: "Tinjau pendaftar baru, dokumen, dan status pembayaran.",
  akun: "Atur akses dan peran akun yang terdaftar.",
  pemain: "Kelola profil pemain dan kelompok umur.",
  kartu_pemain: "Lihat dan cetak kartu ID pemain dengan QR absensi.",
  pelatih: "Atur penugasan pelatih dan kelompok latihan.",
  orang_tua: "Kelola akun orang tua dan tautan ke pemain.",
  konten: "Perbarui informasi, berita, serta dokumentasi situs.",
  jadwal: "Atur agenda latihan untuk setiap kelompok umur.",
  absensi: "Catat dan tinjau kehadiran pemain.",
  rapor: "Tinjau perkembangan dan penilaian pemain.",
  spp: "Kelola tagihan dan verifikasi pembayaran SPP.",
  gateway: "Atur konfigurasi kanal pembayaran digital.",
};

export const Route = createFileRoute("/app")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ruang Internal - SSB Astro M.E Makassar" },
      {
        name: "description",
        content: "Ruang kerja pengurus, pelatih, dan orang tua SSB Astro M.E Makassar.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppWorkspace,
});

function AppWorkspace() {
  const navigate = useNavigate();
  const auth = useAuth();
  const [adminTab, setAdminTab] = useState("ringkasan");
  const [coachTab, setCoachTab] = useState("jadwal");
  const [adminLoading, setAdminLoading] = useState(true);
  const [adminLoadError, setAdminLoadError] = useState("");
  const [counts, setCounts] = useState({ applications: 0, accounts: 0, players: 0 });
  const [accounts, setAccounts] = useState<
    Array<{
      id: string;
      full_name: string;
      email: string;
      phone: string;
      status: string;
      roles: string[];
      linkedPlayers: string[];
    }>
  >([]);
  const [applications, setApplications] = useState<PpdbApplication[]>([]);
  const [paymentEvents, setPaymentEvents] = useState<
    Array<{
      id: string;
      entity_id: string;
      status_before: string | null;
      status_after: string;
      actor_id: string | null;
      created_at: string;
    }>
  >([]);
  const [ageGroups, setAgeGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const [accountNotice, setAccountNotice] = useState("");
  const [accountStatusFilter, setAccountStatusFilter] = useState("all");
  const [accountRoleFilter, setAccountRoleFilter] = useState("all");
  const [assignedRoles, setAssignedRoles] = useState<
    Record<string, "admin" | "pelatih" | "orang_tua">
  >({});
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [applicationNotes, setApplicationNotes] = useState<Record<string, string>>({});
  const [ppdbNotice, setPpdbNotice] = useState("");
  const [ppdbTempPassword, setPpdbTempPassword] = useState("");

  useEffect(() => {
    if (!auth.loading && !auth.session) void navigate({ to: "/masuk", replace: true });
  }, [auth.loading, auth.session, navigate]);

  const loadAdminData = useCallback(async () => {
    setAdminLoading(true);
    setAdminLoadError("");
    const [
      applicationCount,
      accountCount,
      playerCount,
      profileRows,
      applicationRows,
      paymentEventRows,
      groupRows,
      activeRoleRows,
      parentLinkRows,
      playerRows,
    ] = await Promise.all([
      supabase
        .from("ppdb_applications")
        .select("id", { count: "exact", head: true })
        .eq("status", "baru"),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase.from("players").select("id", { count: "exact", head: true }),
      supabase.from("profiles").select("id,full_name,email,phone,status").order("full_name"),
      supabase
        .from("ppdb_applications")
        .select(
          "id,reg_code,child_name,parent_name,parent_email,parent_phone,parent_occupation,birth_date,birth_place,gender,position,nickname,school,school_address,school_grade,height_cm,weight_kg,blood_type,medical_history,address,payment_method,registration_fee,payment_status,status,admin_note,created_at,photo_path,document_path,payment_proof_path",
        )
        .order("created_at", { ascending: false }),
      supabase
        .from("payment_status_events")
        .select("id,entity_id,status_before,status_after,actor_id,created_at")
        .eq("entity_type", "ppdb_application")
        .order("created_at", { ascending: false }),
      supabase.from("age_groups").select("id,name").order("sort_order"),
      supabase.from("user_roles").select("user_id,role"),
      supabase.from("parent_players").select("parent_id,player_id"),
      supabase.from("players").select("id,full_name"),
    ]);
    const queryError =
      applicationCount.error ??
      accountCount.error ??
      playerCount.error ??
      profileRows.error ??
      applicationRows.error ??
      paymentEventRows.error ??
      groupRows.error ??
      activeRoleRows.error ??
      parentLinkRows.error ??
      playerRows.error;
    if (queryError) {
      setAdminLoadError(queryError.message || "Data ruang admin gagal dimuat.");
      setAdminLoading(false);
      return;
    }
    setCounts({
      applications: applicationCount.count ?? 0,
      accounts: accountCount.count ?? 0,
      players: playerCount.count ?? 0,
    });
    setApplications(applicationRows.data ?? []);
    setPaymentEvents(paymentEventRows.data ?? []);
    setApplicationNotes((current) => {
      const next = { ...current };
      for (const application of applicationRows.data ?? []) {
        if (!(application.id in next)) next[application.id] = application.admin_note ?? "";
      }
      return next;
    });
    setAgeGroups(groupRows.data ?? []);
    const roleMap = new Map<string, string[]>();
    for (const row of activeRoleRows.data ?? []) {
      const roles = roleMap.get(row.user_id) ?? [];
      roles.push(row.role);
      roleMap.set(row.user_id, roles);
    }
    const playerNames = new Map(
      (playerRows.data ?? []).map((player) => [player.id, player.full_name]),
    );
    const linkedPlayerIds = new Map<string, string[]>();
    for (const link of parentLinkRows.data ?? []) {
      const playerIds = linkedPlayerIds.get(link.parent_id) ?? [];
      playerIds.push(link.player_id);
      linkedPlayerIds.set(link.parent_id, playerIds);
    }
    setAccounts(
      (profileRows.data ?? []).map((profile) => ({
        ...profile,
        roles: roleMap.get(profile.id) ?? [],
        linkedPlayers: (linkedPlayerIds.get(profile.id) ?? [])
          .map((playerId) => playerNames.get(playerId))
          .filter((name): name is string => Boolean(name)),
      })),
    );
    setSelectedGroupIds((current) => {
      const next = { ...current };
      const availableGroups = groupRows.data ?? [];
      const availableIds = new Set(availableGroups.map((group) => group.id));
      for (const application of applicationRows.data ?? []) {
        const selectedGroupId = next[application.id];
        if (!selectedGroupId || !availableIds.has(selectedGroupId)) {
          const suggested = suggestAgeGroup(
            application.birth_date,
            new Date(),
            availableGroups.map((group) => group.name),
          );
          const suggestedGroup = availableGroups.find((group) => group.name === suggested);
          next[application.id] = suggestedGroup?.id ?? "";
        }
      }
      return next;
    });
    setAdminLoading(false);
  }, []);

  useEffect(() => {
    if (auth.isAdmin) void loadAdminData();
  }, [auth.isAdmin, loadAdminData]);

  async function createManagedAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountNotice("");
    const data = new FormData(event.currentTarget);
    setBusyId("create-account");
    try {
      const result = await createAccount({
        data: {
          full_name: String(data.get("full_name") ?? ""),
          email: String(data.get("email") ?? ""),
          phone: String(data.get("phone") ?? ""),
          role: String(data.get("role") ?? "orang_tua") as "admin" | "pelatih" | "orang_tua",
          password: String(data.get("password") ?? ""),
        },
      });
      setAccountNotice(`Akun ${result.email} berhasil disiapkan.`);
      event.currentTarget.reset();
      setCreateAccountOpen(false);
      await loadAdminData();
    } catch (error) {
      setAccountNotice(error instanceof Error ? error.message : "Akun gagal dibuat.");
    } finally {
      setBusyId("");
    }
  }

  async function approveAccount(id: string, role: "admin" | "pelatih" | "orang_tua") {
    setBusyId(id);
    setAccountNotice("");
    try {
      await updateAccount({ data: { userId: id, status: "active", role } });
      const account = accounts.find((item) => item.id === id);
      setAccountNotice(
        `${account?.full_name || account?.email || "Akun"} disetujui sebagai ${ROLE_LABEL[role]}.`,
      );
      await loadAdminData();
    } catch (error) {
      setAccountNotice(error instanceof Error ? error.message : "Akun gagal diaktifkan.");
    } finally {
      setBusyId("");
    }
  }

  async function rejectAccount(id: string) {
    setBusyId(id);
    setAccountNotice("");
    try {
      await updateAccount({ data: { userId: id, status: "rejected", role: null } });
      setAccountNotice("Akun berhasil ditolak.");
      await loadAdminData();
    } catch (error) {
      setAccountNotice(error instanceof Error ? error.message : "Akun gagal ditolak.");
    } finally {
      setBusyId("");
    }
  }

  async function acceptApplication(id: string) {
    const ageGroupId = selectedGroupIds[id];
    if (!ageGroupId) return;
    setBusyId(id);
    setPpdbNotice("");
    setPpdbTempPassword("");
    try {
      const result = await acceptPpdb({
        data: { applicationId: id, ageGroupId, adminNote: applicationNotes[id] ?? "" },
      });
      setPpdbTempPassword(result.tempPassword ?? "");
      setPpdbNotice(
        result.tempPassword
          ? `Pendaftaran diterima. Akun orang tua baru dibuat: ${result.email}`
          : `Pendaftaran diterima. Akun orang tua yang sudah ada digunakan: ${result.email}`,
      );
      await loadAdminData();
    } catch (error) {
      setPpdbNotice(error instanceof Error ? error.message : "Pendaftaran gagal diproses.");
    } finally {
      setBusyId("");
    }
  }

  async function revokeAccountRole(id: string, role: "admin" | "pelatih" | "orang_tua") {
    setBusyId(id);
    setAccountNotice("");
    try {
      await revokeRole({ data: { userId: id, role } });
      setAccountNotice("Peran berhasil dicabut.");
      await loadAdminData();
    } catch (error) {
      setAccountNotice(error instanceof Error ? error.message : "Peran gagal dicabut.");
    } finally {
      setBusyId("");
    }
  }

  async function openPrivateFile(path: string | null) {
    if (!path) return;
    const url = await signedUrl(path);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  async function rejectApplication(id: string) {
    setBusyId(id);
    setPpdbNotice("");
    try {
      const { error } = await supabase
        .from("ppdb_applications")
        .update({ status: "ditolak", admin_note: applicationNotes[id] ?? "" })
        .eq("id", id)
        .eq("status", "baru");
      if (error) throw error;
      setPpdbNotice("Pendaftaran ditolak.");
      await loadAdminData();
    } catch (error) {
      setPpdbNotice(error instanceof Error ? error.message : "Pendaftaran gagal ditolak.");
    } finally {
      setBusyId("");
    }
  }

  async function verifyApplicationPayment(id: string, paymentStatus: "lunas" | "belum") {
    setBusyId(id);
    setPpdbNotice("");
    try {
      const { error } = await supabase
        .from("ppdb_applications")
        .update({ payment_status: paymentStatus })
        .eq("id", id);
      if (error) throw error;
      setPpdbNotice(
        paymentStatus === "lunas"
          ? "Pembayaran PPDB ditandai lunas."
          : "Status pembayaran dikembalikan belum dibayar.",
      );
      await loadAdminData();
    } catch (error) {
      setPpdbNotice(error instanceof Error ? error.message : "Status pembayaran gagal diperbarui.");
    } finally {
      setBusyId("");
    }
  }

  if (auth.loading)
    return (
      <SiteLayout mobileNavigation={false}>
        <PageHero title="Memuat ruang internal" />
      </SiteLayout>
    );
  if (!auth.session) {
    return (
      <SiteLayout mobileNavigation={false}>
        <PageHero title="Mengalihkan ke halaman masuk" />
        <section className="mx-auto max-w-xl px-4 py-10">
          <Card>
            <CardContent className="space-y-4 p-6">
              <p role="status" className="text-sm text-muted-foreground">
                Anda perlu masuk untuk membuka ruang internal.
              </p>
              <Button onClick={() => void navigate({ to: "/masuk", replace: true })}>Masuk</Button>
            </CardContent>
          </Card>
        </section>
      </SiteLayout>
    );
  }

  if (auth.accountError) {
    return (
      <SiteLayout mobileNavigation={false}>
        <PageHero title="Data akun gagal dimuat" />
        <section className="mx-auto max-w-xl px-4 py-10">
          <Card>
            <CardContent className="space-y-4 p-6">
              <p className="text-sm text-muted-foreground">
                Informasi profil dan peran belum dapat dibaca. Coba muat ulang data akun.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void auth.retryAccount()}>Coba lagi</Button>
                <Button variant="outline" onClick={() => void auth.signOut()}>
                  Keluar
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </SiteLayout>
    );
  }

  if (!auth.hasAccess) {
    return (
      <SiteLayout mobileNavigation={false}>
        <PageHero title="Akun belum dapat digunakan" />
        <section className="mx-auto max-w-xl px-4 py-10">
          <Card>
            <CardContent className="space-y-4 p-6">
              <p>
                Status akun:{" "}
                <strong>
                  {ACCOUNT_STATUS_LABEL[auth.profile?.status ?? "pending"] ??
                    "Menunggu persetujuan"}
                </strong>
              </p>
              <p className="text-sm text-muted-foreground">
                Akun masih menunggu aktivasi atau penugasan peran oleh Admin SSB. Cek kembali
                setelah persetujuan diberikan.
              </p>
              <Button variant="outline" onClick={() => void auth.signOut()}>
                Keluar
              </Button>
            </CardContent>
          </Card>
        </section>
      </SiteLayout>
    );
  }

  const roleLabels = auth.roles.map((role) => ROLE_LABEL[role]).join(", ");
  const activeWorkspaceValue = auth.isAdmin ? adminTab : auth.isCoach ? coachTab : "orang_tua";
  const activeWorkspaceLabel =
    [...ADMIN_NAV, ...COACH_NAV].find((item) => item.value === activeWorkspaceValue)?.label ??
    "Informasi pemain";
  const accountColumns: DataTableColumn<(typeof accounts)[number]>[] = [
    {
      id: "full_name",
      header: "Nama",
      cell: (account) => <span className="font-medium">{account.full_name || account.email}</span>,
      sortValue: (account) => account.full_name || account.email,
    },
    {
      id: "email",
      header: "Email",
      cell: (account) => account.email,
      sortValue: (account) => account.email,
    },
    {
      id: "phone",
      header: "Telepon",
      cell: (account) => account.phone || "-",
      sortValue: (account) => account.phone,
    },
    {
      id: "roles",
      header: "Peran",
      cell: (account) =>
        account.status === "active" ? (
          <div className="flex flex-wrap gap-1">
            {account.roles.map((role) => (
              <span key={`${account.id}-${role}`} className="rounded-sm bg-muted px-2 py-1 text-xs">
                {ROLE_LABEL[role] ?? role}
              </span>
            ))}
          </div>
        ) : (
          <Select
            value={assignedRoles[account.id] ?? "orang_tua"}
            onValueChange={(role) =>
              setAssignedRoles((current) => ({
                ...current,
                [account.id]: role as "admin" | "pelatih" | "orang_tua",
              }))
            }
          >
            <SelectTrigger
              aria-label={`Pilih peran ${account.full_name || account.email}`}
              className="w-36"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="orang_tua">Orang tua</SelectItem>
              <SelectItem value="pelatih">Pelatih</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        ),
      sortValue: (account) => account.roles.map((role) => ROLE_LABEL[role] ?? role).join(", "),
    },
    {
      id: "linkedPlayers",
      header: "Pemain tertaut",
      cell: (account) =>
        account.roles.includes("orang_tua")
          ? account.linkedPlayers.join(", ") || "Belum tertaut"
          : "-",
      sortValue: (account) => account.linkedPlayers.join(", "),
      className: "max-w-64 whitespace-normal",
    },
    {
      id: "status",
      header: "Status",
      cell: (account) => ACCOUNT_STATUS_LABEL[account.status] ?? account.status,
      sortValue: (account) => ACCOUNT_STATUS_LABEL[account.status] ?? account.status,
    },
  ];

  return (
    <SiteLayout mobileNavigation={false}>
      <PageHero
        title="Ruang Internal"
        subtitle={`Masuk sebagai ${auth.profile?.full_name || auth.user?.email} · ${roleLabels}`}
      />
      <section className="mx-auto max-w-6xl px-4 py-8 pb-24 md:py-10">
        <header className="mb-6 border-b border-border pb-5">
          <p className="text-xs font-semibold uppercase text-primary">Modul kerja</p>
          <h2 className="mt-1 font-display text-2xl font-semibold">{activeWorkspaceLabel}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {WORKSPACE_DESCRIPTIONS[activeWorkspaceValue] ??
              "Ringkasan informasi pemain yang terhubung dengan akun Anda."}
          </p>
        </header>
        {auth.isAdmin ? (
          <Tabs value={adminTab} onValueChange={setAdminTab}>
            <div className="grid gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
              <WorkspaceNavigation
                items={ADMIN_NAV}
                active={adminTab}
                onChange={setAdminTab}
                bottomValues={["ringkasan", "pertandingan", "pemain", "akun"]}
              />
              <div className="min-w-0 pb-20 lg:pb-0">
                <TabsContent value="ringkasan">
                  {adminLoading ? (
                    <p role="status" className="mb-4 text-sm text-muted-foreground">
                      Memuat ringkasan...
                    </p>
                  ) : null}
                  {adminLoadError ? (
                    <div
                      role="alert"
                      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-destructive/30 bg-destructive/5 p-3 text-sm"
                    >
                      <p className="text-destructive">{adminLoadError}</p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void loadAdminData()}
                      >
                        Coba lagi
                      </Button>
                    </div>
                  ) : null}
                  {!adminLoading && !adminLoadError ? (
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Stat
                        title="PPDB menunggu seleksi"
                        value={counts.applications}
                        icon={ClipboardCheck}
                      />
                      <Stat
                        title="Akun menunggu persetujuan"
                        value={counts.accounts}
                        icon={UserCog}
                      />
                      <Stat title="Pemain aktif" value={counts.players} icon={Users} />
                    </div>
                  ) : null}
                  <ModuleGrid
                    items={[
                      ["Kelola akun", "Aktivasi, penolakan, peran, dan cabut akses akun.", UserCog],
                      [
                        "Seleksi PPDB",
                        "Verifikasi berkas dan terima atau tolak pendaftar.",
                        ClipboardCheck,
                      ],
                      ["Data pemain", "Kelola profil pemain, kelompok umur, dan orang tua.", Users],
                      ["Konten web", "Kelola profil SSB, berita, dan dokumentasi.", Newspaper],
                      [
                        "Jadwal & absensi",
                        "Pantau jadwal latihan dan rekap kehadiran.",
                        CalendarDays,
                      ],
                      ["Keuangan SPP", "Buat tagihan dan verifikasi bukti pembayaran.", CreditCard],
                    ]}
                  />
                </TabsContent>
                <TabsContent value="ppdb" className="mt-6">
                  <PpdbAdminModule
                    applications={applications}
                    paymentEvents={paymentEvents}
                    accounts={accounts.map(({ id, full_name }) => ({ id, full_name }))}
                    ageGroups={ageGroups}
                    selectedGroupIds={selectedGroupIds}
                    applicationNotes={applicationNotes}
                    loading={adminLoading}
                    loadError={adminLoadError}
                    busyId={busyId}
                    notice={ppdbNotice}
                    tempPassword={ppdbTempPassword}
                    onRetry={() => void loadAdminData()}
                    onGroupChange={(applicationId, groupId) =>
                      setSelectedGroupIds((current) => ({ ...current, [applicationId]: groupId }))
                    }
                    onNoteChange={(applicationId, note) =>
                      setApplicationNotes((current) => ({ ...current, [applicationId]: note }))
                    }
                    onAccept={(applicationId) => void acceptApplication(applicationId)}
                    onReject={(applicationId) => void rejectApplication(applicationId)}
                    onVerifyPayment={(applicationId, status) =>
                      void verifyApplicationPayment(applicationId, status)
                    }
                    onOpenPrivateFile={(filePath) => void openPrivateFile(filePath)}
                  />
                </TabsContent>
                <TabsContent value="akun" className="mt-6">
                  {!createAccountOpen && accountNotice ? (
                    <p className="mb-4 rounded-md border border-border bg-muted p-3 text-sm">
                      {accountNotice}
                    </p>
                  ) : null}
                  <DataTable
                    rows={accounts}
                    loading={adminLoading}
                    loadError={adminLoadError}
                    onRetry={() => void loadAdminData()}
                    rowKey={(account) => account.id}
                    columns={accountColumns}
                    mobileCard={(account) => (
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold">{account.full_name || account.email}</p>
                            <p className="break-all text-sm text-muted-foreground">
                              {account.email}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-sm bg-muted px-2 py-1 text-xs">
                            {ACCOUNT_STATUS_LABEL[account.status] ?? account.status}
                          </span>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                          <div>
                            <dt className="text-xs text-muted-foreground">Telepon</dt>
                            <dd>{account.phone || "-"}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Pemain tertaut</dt>
                            <dd>{account.linkedPlayers.join(", ") || "Belum tertaut"}</dd>
                          </div>
                        </dl>
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">Peran</p>
                          {account.status === "active" ? (
                            <div className="flex flex-wrap gap-1">
                              {account.roles.map((role) => (
                                <span key={role} className="rounded-sm bg-muted px-2 py-1 text-xs">
                                  {ROLE_LABEL[role] ?? role}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <Select
                              value={assignedRoles[account.id] ?? "orang_tua"}
                              onValueChange={(role) =>
                                setAssignedRoles((current) => ({
                                  ...current,
                                  [account.id]: role as "admin" | "pelatih" | "orang_tua",
                                }))
                              }
                            >
                              <SelectTrigger
                                aria-label={`Pilih peran ${account.full_name || account.email}`}
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="orang_tua">Orang tua</SelectItem>
                                <SelectItem value="pelatih">Pelatih</SelectItem>
                                <SelectItem value="admin">Admin</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>
                    )}
                    rowSearchText={(account) =>
                      `${account.full_name} ${account.email} ${account.phone} ${account.roles.join(" ")} ${account.linkedPlayers.join(" ")}`
                    }
                    searchPlaceholder="Cari nama, email, telepon, atau pemain"
                    filters={[
                      {
                        id: "status",
                        label: "Status",
                        value: accountStatusFilter,
                        onChange: setAccountStatusFilter,
                        options: [
                          { value: "all", label: "Semua status" },
                          { value: "pending", label: "Menunggu" },
                          { value: "active", label: "Aktif" },
                          { value: "rejected", label: "Ditolak" },
                        ],
                      },
                      {
                        id: "roles",
                        label: "Peran",
                        value: accountRoleFilter,
                        onChange: setAccountRoleFilter,
                        options: [
                          { value: "all", label: "Semua peran" },
                          { value: "admin", label: "Admin" },
                          { value: "pelatih", label: "Pelatih" },
                          { value: "orang_tua", label: "Orang tua" },
                        ],
                      },
                    ]}
                    toolbar={
                      <Button
                        onClick={() => {
                          setAccountNotice("");
                          setCreateAccountOpen(true);
                        }}
                      >
                        <Plus className="size-4" />
                        Buat akun
                      </Button>
                    }
                    primaryActions={(account) =>
                      account.status === "active"
                        ? []
                        : [
                            {
                              label: account.status === "rejected" ? "Aktifkan ulang" : "Setujui",
                              disabled: busyId === account.id,
                              onSelect: () =>
                                void approveAccount(
                                  account.id,
                                  assignedRoles[account.id] ?? "orang_tua",
                                ),
                            },
                          ]
                    }
                    actions={(account) =>
                      account.status === "active"
                        ? account.roles.map((role) => ({
                            label: `Cabut ${ROLE_LABEL[role] ?? role}`,
                            disabled: busyId === account.id,
                            confirm: {
                              title: "Cabut peran akun?",
                              description: `Peran ${ROLE_LABEL[role] ?? role} akan dicabut dari ${account.full_name || account.email}.`,
                              confirmLabel: "Cabut peran",
                            },
                            destructive: true,
                            onSelect: () =>
                              void revokeAccountRole(
                                account.id,
                                role as "admin" | "pelatih" | "orang_tua",
                              ),
                          }))
                        : account.status === "pending"
                          ? [
                              {
                                label: "Tolak",
                                disabled: busyId === account.id,
                                confirm: {
                                  title: "Tolak akun?",
                                  description: `Akun ${account.full_name || account.email} akan ditolak.`,
                                  confirmLabel: "Tolak akun",
                                },
                                destructive: true,
                                onSelect: () => void rejectAccount(account.id),
                              },
                            ]
                          : []
                    }
                    emptyTitle="Belum ada akun"
                    emptyDescription="Akun yang terdaftar akan muncul di tabel ini."
                  />
                  <Dialog
                    open={createAccountOpen}
                    onOpenChange={(open) => {
                      setCreateAccountOpen(open);
                    }}
                  >
                    <DialogContent className="max-h-[90vh] overflow-y-auto">
                      <DialogHeader>
                        <DialogTitle>Buat akun</DialogTitle>
                      </DialogHeader>
                      <form onSubmit={createManagedAccount} className="grid gap-3 sm:grid-cols-2">
                        <div className="grid gap-2">
                          <Label htmlFor="managed_full_name">Nama lengkap</Label>
                          <Input id="managed_full_name" name="full_name" required />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="managed_email">Email</Label>
                          <Input id="managed_email" name="email" type="email" required />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="managed_phone">Nomor telepon</Label>
                          <Input id="managed_phone" name="phone" />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="managed_password">Kata sandi</Label>
                          <Input
                            id="managed_password"
                            name="password"
                            type="password"
                            autoComplete="new-password"
                            minLength={8}
                            maxLength={128}
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="managed_role">Peran</Label>
                          <select
                            id="managed_role"
                            name="role"
                            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                          >
                            <option value="orang_tua">Orang tua</option>
                            <option value="pelatih">Pelatih</option>
                            <option value="admin">Admin</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <Button type="submit" disabled={busyId === "create-account"}>
                            {busyId === "create-account" ? "Membuat akun..." : "Buat akun"}
                          </Button>
                        </div>
                      </form>
                      {accountNotice ? (
                        <p className="rounded-md border border-border bg-muted p-3 text-sm">
                          {accountNotice}
                        </p>
                      ) : null}
                    </DialogContent>
                  </Dialog>
                </TabsContent>
                <TabsContent value="pertandingan" className="mt-0">
                  <MatchModule />
                </TabsContent>
                <TabsContent value="konten" className="mt-6">
                  <AdminContentModule />
                </TabsContent>
                <TabsContent value="pemain" className="mt-6">
                  <PlayerAdminModule
                    onOpenCoaches={() => setAdminTab("pelatih")}
                    onOpenParents={() => setAdminTab("orang_tua")}
                  />
                </TabsContent>
                <TabsContent value="kartu_pemain" className="mt-6">
                  <PlayerIdCardModule />
                </TabsContent>
                <TabsContent value="pelatih" className="mt-6">
                  <CoachModule />
                </TabsContent>
                <TabsContent value="orang_tua" className="mt-6">
                  <ParentAdminModule />
                </TabsContent>
                <TabsContent value="jadwal" className="mt-6">
                  <TrainingModule admin />
                </TabsContent>
                <TabsContent value="absensi" className="mt-6">
                  <AttendanceModule admin coach={auth.isCoach} />
                </TabsContent>
                <TabsContent value="rapor" className="mt-6">
                  <AssessmentModule />
                </TabsContent>
                <TabsContent value="spp" className="mt-6">
                  <FeeAdminModule />
                </TabsContent>
                <TabsContent value="gateway" className="mt-6">
                  <PaymentGatewayModule />
                </TabsContent>
              </div>
            </div>
          </Tabs>
        ) : auth.isCoach ? (
          <Tabs value={coachTab} onValueChange={setCoachTab}>
            <div className="grid gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
              <WorkspaceNavigation
                items={COACH_NAV}
                active={coachTab}
                onChange={setCoachTab}
                bottomValues={["jadwal", "pertandingan", "absensi"]}
              />
              <div className="min-w-0 pb-20 lg:pb-0">
                <TabsContent value="jadwal" className="mt-6">
                  <TrainingModule admin={false} />
                </TabsContent>
                <TabsContent value="pertandingan" className="mt-0">
                  <MatchModule />
                </TabsContent>
                <TabsContent value="absensi" className="mt-6">
                  <AttendanceModule admin={false} coach />
                </TabsContent>
                <TabsContent value="rapor" className="mt-6">
                  <AssessmentModule />
                </TabsContent>
              </div>
            </div>
          </Tabs>
        ) : (
          <ParentModule parentId={auth.user?.id ?? ""} />
        )}
        <div className="mt-8 flex justify-end">
          <Button
            variant="outline"
            onClick={() => void auth.signOut().then(() => navigate({ to: "/masuk" }))}
          >
            Keluar
          </Button>
        </div>
      </section>
    </SiteLayout>
  );
}

function Stat({ title, value, icon: Icon }: { title: string; value: number; icon: typeof Users }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <Icon className="size-8 text-primary" />
        <div>
          <p className="font-display text-3xl font-semibold tabular-nums">{value}</p>
          <p className="text-sm text-muted-foreground">{title}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ModuleGrid({ items }: { items: Array<[string, string, typeof Users]> }) {
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([title, text, Icon]) => (
        <Card key={title}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Icon className="size-5 text-primary" />
              {title}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{text}</p>
            <p className="mt-4 text-xs font-semibold uppercase text-primary">
              Modul dalam pengembangan bertahap
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function WorkspaceNavigation({
  items,
  active,
  onChange,
  bottomValues,
}: {
  items: WorkspaceNavItem[];
  active: string;
  onChange: (value: string) => void;
  bottomValues: string[];
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomItems = items.filter((item) => bottomValues.includes(item.value));

  function choose(value: string) {
    onChange(value);
    setMenuOpen(false);
  }

  return (
    <>
      <aside className="hidden lg:block">
        <nav
          className="sticky top-20 flex flex-col gap-1 border-r border-border pr-3"
          aria-label="Menu ruang internal"
        >
          {items.map(({ value, label, icon: Icon }) => (
            <Button
              key={value}
              type="button"
              variant={active === value ? "secondary" : "ghost"}
              className="w-full justify-start gap-3"
              aria-current={active === value ? "page" : undefined}
              onClick={() => onChange(value)}
            >
              <Icon className="size-4" />
              {label}
            </Button>
          ))}
        </nav>
      </aside>

      <div className="mb-4 flex items-center justify-end gap-3 lg:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label="Buka menu internal">
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72">
            <SheetTitle className="font-display uppercase">Menu internal</SheetTitle>
            <nav className="mt-5 grid gap-1" aria-label="Menu modul">
              {items.map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant={active === value ? "secondary" : "ghost"}
                  className="justify-start gap-3"
                  onClick={() => choose(value)}
                >
                  <Icon className="size-4" />
                  {label}
                </Button>
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-background/95 px-1 pt-1 backdrop-blur-md lg:hidden"
        style={{
          gridTemplateColumns: `repeat(${bottomItems.length}, minmax(0, 1fr))`,
          paddingBottom: "max(0.25rem, env(safe-area-inset-bottom))",
        }}
        aria-label="Navigasi ruang internal"
      >
        {bottomItems.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            className={`h-auto min-h-14 flex-col gap-1 px-1 text-[10px] ${active === value ? "text-primary" : "text-muted-foreground"}`}
            aria-current={active === value ? "page" : undefined}
            onClick={() => onChange(value)}
          >
            <Icon className="size-4" />
            <span className="truncate">{label}</span>
          </Button>
        ))}
      </nav>
    </>
  );
}
