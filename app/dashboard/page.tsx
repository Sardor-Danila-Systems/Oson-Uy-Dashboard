"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Building2, Star, TrendingUp, Users, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch, ApiAuthError, clearSession } from "@/lib/api";
import { formatDateWords, formatPhoneNumber, todayIso } from "@/lib/format";
import { PageHeader, TableState, cardCls, fmtDate, useCrmProjects } from "@/components/crm/crm-shared";
import { HomeCard, SalesOverview } from "@/components/home/SalesOverview";

type Lead = {
  id: number;
  name: string;
  phone: string;
  status: string;
  createdAt: string;
  project: { name: string } | null;
};

type HomeData = {
  leads: Lead[];
  projectsCount: number;
  avgRating: number | null;
  totalFeedbacks: number;
};

const LEAD_TONE: Record<string, string> = {
  NEW: "bg-orange-100 text-orange-700",
  CANCELED: "bg-slate-100 text-slate-600",
};

export default function DashboardOverview() {
  const t = useTranslations("Dashboard.overview");
  const locale = useLocale();
  const crmProjects = useCrmProjects();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // /leads и /projects/mine возвращают данные по проектам пользователя
    // (владелец + участник), поэтому сотрудники видят назначенные объекты.
    Promise.all([
      apiFetch<Lead[]>("/leads"),
      apiFetch<{ avgRating: number | null; totalFeedbacks: number }>("/leads/feedback/summary"),
      apiFetch<unknown[]>("/projects/mine"),
    ]).then(
      ([leads, feedback, projects]) =>
        setData({
          leads: Array.isArray(leads) ? leads : [],
          projectsCount: Array.isArray(projects) ? projects.length : 0,
          avgRating: feedback.avgRating,
          totalFeedbacks: feedback.totalFeedbacks,
        }),
      (err: unknown) => {
        if (err instanceof ApiAuthError) clearSession();
        setError(err instanceof Error ? err.message : "Error loading data");
      },
    );
  }, []);

  if (!crmProjects) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#1E3A8A] border-t-transparent"></div>
      </div>
    );
  }

  const leads = data?.leads ?? [];
  const fresh = leads.filter((l) => l.status === "NEW").length;
  const done = leads.length ? Math.round(((leads.length - fresh) / leads.length) * 100) : 0;
  const rating = data?.avgRating ? data.avgRating.toFixed(1) : null;

  const recentLeads = (
    <HomeCard
      title={t("recentLeads")}
      sub={
        data &&
        t("crm.leadsSub", { total: leads.length, fresh, done }) +
          (rating ? `, ${t("crm.ratingSub", { rating })}` : "")
      }
      link={{ href: "/dashboard/leads", text: t("allLeads") }}
    >
      {leads.length === 0 ? (
        <TableState text={data ? t("noLeads") : error ? t("crm.leadsError") : "…"} />
      ) : (
        <ul className="divide-y divide-slate-100">
          {leads.slice(0, 5).map((lead) => (
            <li key={lead.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{lead.name}</p>
                <p className="flex flex-wrap gap-x-2 text-xs text-slate-500">
                  <a
                    href={`tel:+${lead.phone.replace(/\D/g, "")}`}
                    className="whitespace-nowrap hover:text-[#1E3A8A] hover:underline"
                  >
                    {formatPhoneNumber(lead.phone)}
                  </a>
                  {lead.project && <span>{lead.project.name}</span>}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold lowercase first-letter:uppercase ${
                    LEAD_TONE[lead.status] ?? "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {t(`statusLabel.${lead.status}`)}
                </span>
                <p className="mt-0.5 text-xs text-slate-500">
                  {fmtDate(lead.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </HomeCard>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        sub={
          crmProjects.length > 0
            ? formatDateWords(todayIso(), "weekday", locale)
            : t("welcome")
        }
      />

      {error && (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
          {t("crm.leadsError")}: {error}
        </div>
      )}

      {crmProjects.length > 0 ? (
        <SalesOverview projects={crmProjects}>{recentLeads}</SalesOverview>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              title={t("totalLeads")}
              value={data ? leads.length : "…"}
              icon={Users}
              note={fresh ? `+${fresh}` : t("active")}
              color="bg-blue-50 text-blue-600"
            />
            <StatCard
              title={t("projects")}
              value={data?.projectsCount ?? "…"}
              icon={Building2}
              note={t("inCatalog")}
              color="bg-orange-50 text-orange-600"
            />
            <StatCard
              title={t("avgRating")}
              value={rating ?? "—"}
              icon={Star}
              note={`${data?.totalFeedbacks ?? 0} ${t("reviews")}`}
              color="bg-yellow-50 text-yellow-500"
            />
            <StatCard
              title={t("conversion")}
              value={`${done}%`}
              icon={TrendingUp}
              note={t("processed")}
              color="bg-emerald-50 text-emerald-600"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {recentLeads}
            <HomeCard title={t("quickActions")}>
              <div className="divide-y divide-slate-100">
                <QuickAction title={t("addProject")} desc={t("addProjectDesc")} href="/dashboard/projects" />
                <QuickAction title={t("manageFloors")} desc={t("manageFloorsDesc")} href="/dashboard/floors" />
                <QuickAction title={t("setupProfile")} desc={t("setupProfileDesc")} href="/dashboard/profile" />
              </div>
            </HomeCard>
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  note,
  color,
}: {
  title: string;
  value: string | number;
  icon: LucideIcon;
  note: string;
  color: string;
}) {
  return (
    <div className={`${cardCls} p-4`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-xl p-2 ${color}`}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="text-xs font-medium text-slate-500">{note}</span>
      </div>
      <p className="mt-3 text-2xl font-extrabold text-slate-900">{value}</p>
      <p className="text-sm font-medium text-slate-500">{title}</p>
    </div>
  );
}

function QuickAction({ title, desc, href }: { title: string; desc: string; href: string }) {
  return (
    <Link href={href} className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
      <div>
        <p className="font-semibold text-slate-900 group-hover:text-[#1E3A8A]">{title}</p>
        <p className="text-sm text-slate-500">{desc}</p>
      </div>
      <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#1E3A8A]" />
    </Link>
  );
}
