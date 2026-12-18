'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Building2,
  Calendar,
  ExternalLink,
  Filter,
  KeyRound,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
  X,
  AlertCircle,
  CheckCircle2,
  Briefcase,
} from 'lucide-react';
import {
  InstitutionCategory,
  JobField,
  JobPosting,
  JobsApiResponse,
  Region,
} from '@/lib/types';
import { fetchDataGoKrAlioApi, fetchGyeonggiOpenApi } from '@/lib/open-api';

const INSTITUTION_CATEGORIES: InstitutionCategory[] = [
  '경기도 산하 공공기관',
  '서울특별시 투자·출연기관',
  '중앙·국가 공공기관(경기·서울)',
];

const JOB_FIELDS: JobField[] = [
  '행정·사무',
  '시설·안전',
  '연구·기술',
  '복지·상담',
  '환경·조리',
  '운전·안내',
];

const OFFICIAL_PORTALS = [
  { name: '경기도 일자리포털 잡아바', url: 'https://www.jobaba.net' },
  { name: '경기도청 채용정보', url: 'https://www.gg.go.kr' },
  { name: '서울일자리포털', url: 'https://job.seoul.go.kr' },
  { name: '클린아이 잡알리오', url: 'https://job.alio.go.kr' },
  { name: '인사혁신처 나라일터', url: 'https://www.gojobs.go.kr' },
];

function getDaysRemaining(endDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(`${endDateStr}T00:00:00`);
  return Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDday(days: number): { label: string; urgent: boolean; closed: boolean } {
  if (days < 0) return { label: '마감', urgent: false, closed: true };
  if (days === 0) return { label: 'D-DAY', urgent: true, closed: false };
  return { label: `D-${days}`, urgent: days <= 3, closed: false };
}

interface Props {
  initialData: JobsApiResponse;
}

export default function JobRadarClient({ initialData }: Props) {
  const [data, setData] = useState<JobsApiResponse>(initialData);
  const [loading, setLoading] = useState(false);

  // Filters
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<'ALL' | Region>('ALL');
  const [selectedCategories, setSelectedCategories] = useState<InstitutionCategory[]>([]);
  const [selectedFields, setSelectedFields] = useState<JobField[]>([]);
  const [deadlineFilter, setDeadlineFilter] = useState<'active' | 'urgent' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'deadline' | 'latest' | 'headcount'>('deadline');
  const [onlyBookmarks, setOnlyBookmarks] = useState(false);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  // Bookmarks & API Keys (browser localStorage)
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [ggDataKey, setGgDataKey] = useState('');
  const [dataGoKrKey, setDataGoKrKey] = useState('');

  // Modals / Drawers
  const [selectedJob, setSelectedJob] = useState<JobPosting | null>(null);
  const [apiModalOpen, setApiModalOpen] = useState(false);

  useEffect(() => {
    try {
      const savedBookmarks = localStorage.getItem('gg_seoul_job_bookmarks');
      if (savedBookmarks) setBookmarks(JSON.parse(savedBookmarks));

      const savedGg = localStorage.getItem('gg_data_api_key') || '';
      const savedAlio = localStorage.getItem('data_go_kr_api_key') || '';
      setGgDataKey(savedGg);
      setDataGoKrKey(savedAlio);

      fetchLiveJobs(savedGg, savedAlio);
    } catch {
      fetchLiveJobs('', '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchLiveJobs(ggKey = ggDataKey, alioKey = dataGoKrKey) {
    setLoading(true);
    try {
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
      const staticRes = await fetch(`${basePath}/data/jobs.json`, {
        cache: 'no-store',
      });
      const staticData: JobsApiResponse = staticRes.ok
        ? await staticRes.json()
        : initialData;

      const trimmedGg = ggKey.trim();
      const trimmedAlio = alioKey.trim();

      if (!trimmedGg && !trimmedAlio) {
        setData(staticData);
        return;
      }

      const liveJobs: JobPosting[] = [];
      const sourcesUsed: string[] = [];
      const warnings: string[] = [];

      const tasks: Promise<void>[] = [];
      if (trimmedGg) {
        tasks.push(
          fetchGyeonggiOpenApi(trimmedGg).then((res) => {
            if (res.warning) warnings.push(res.warning);
            if (res.jobs.length > 0) {
              liveJobs.push(...res.jobs);
              sourcesUsed.push('경기데이터드림(잡아바)');
            }
          })
        );
      }
      if (trimmedAlio) {
        tasks.push(
          fetchDataGoKrAlioApi(trimmedAlio).then((res) => {
            if (res.warning) warnings.push(res.warning);
            if (res.jobs.length > 0) {
              liveJobs.push(...res.jobs);
              sourcesUsed.push('공공데이터포털(알리오)');
            }
          })
        );
      }
      await Promise.all(tasks);

      if (liveJobs.length > 0) {
        setData({
          jobs: liveJobs,
          mode: 'live',
          sourcesUsed,
          warnings,
          fetchedAt: new Date().toISOString(),
        });
      } else {
        setData({
          ...staticData,
          warnings: [
            ...warnings,
            ...(warnings.length === 0
              ? ['입력한 API 키에서 조회된 공고가 없어 기본 데이터를 표시합니다.']
              : []),
          ],
        });
      }
    } finally {
      setLoading(false);
    }
  }

  function toggleBookmark(id: string, e?: React.MouseEvent) {
    if (e) e.stopPropagation();
    setBookmarks((prev) => {
      const next = prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id];
      try {
        localStorage.setItem('gg_seoul_job_bookmarks', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function toggleCategory(cat: InstitutionCategory) {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  }

  function toggleField(field: JobField) {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  }

  function saveApiKeys(e: React.FormEvent) {
    e.preventDefault();
    try {
      localStorage.setItem('gg_data_api_key', ggDataKey.trim());
      localStorage.setItem('data_go_kr_api_key', dataGoKrKey.trim());
    } catch {
      // ignore
    }
    setApiModalOpen(false);
    fetchLiveJobs(ggDataKey.trim(), dataGoKrKey.trim());
  }

  const stats = useMemo(() => {
    const active = data.jobs.filter((j) => getDaysRemaining(j.endDate) >= 0);
    return {
      total: active.length,
      gyeonggi: active.filter((j) => j.region === '경기도').length,
      seoul: active.filter((j) => j.region === '서울특별시').length,
      urgent: active.filter((j) => {
        const d = getDaysRemaining(j.endDate);
        return d >= 0 && d <= 7;
      }).length,
    };
  }, [data.jobs]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.jobs
      .filter((job) => {
        if (onlyBookmarks && !bookmarks.includes(job.id)) return false;
        if (regionFilter !== 'ALL' && job.region !== regionFilter) return false;
        if (
          selectedCategories.length > 0 &&
          !selectedCategories.includes(job.institutionCategory)
        ) {
          return false;
        }
        if (selectedFields.length > 0 && !selectedFields.includes(job.jobField)) {
          return false;
        }

        const days = getDaysRemaining(job.endDate);
        if (deadlineFilter === 'active' && days < 0) return false;
        if (deadlineFilter === 'urgent' && (days < 0 || days > 7)) return false;

        if (q) {
          const hay =
            `${job.title} ${job.institution} ${job.subRegion} ${job.jobField} ${job.employmentType}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'deadline') {
          return a.endDate.localeCompare(b.endDate);
        }
        if (sortBy === 'latest') {
          return b.startDate.localeCompare(a.startDate);
        }
        return b.headcount - a.headcount;
      });
  }, [
    data.jobs,
    onlyBookmarks,
    bookmarks,
    regionFilter,
    selectedCategories,
    selectedFields,
    deadlineFilter,
    query,
    sortBy,
  ]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Civic Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#0F4C81] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#101828] truncate">
                공무직을 찾아라!
              </h1>
              <p className="text-xs text-[#475467] hidden sm:block">
                경기도·서울특별시 근무 가능 공공기관 무기계약직(공무직) 공고 통합 조회
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                data.mode === 'live'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  data.mode === 'live' ? 'bg-emerald-600' : 'bg-slate-500'
                }`}
              />
              {data.mode === 'live' ? '실시간 Open API 연동' : '데모 데이터 모드'}
            </span>

            <button
              type="button"
              onClick={() => setOnlyBookmarks((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                onlyBookmarks
                  ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                  : 'bg-white text-[#101828] border-[#E4E7EC] hover:bg-slate-50'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span className="hidden sm:inline">관심 공고</span>
              <span className="tabular-nums text-xs px-1.5 py-0.5 rounded bg-black/10">
                {bookmarks.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-white text-[#101828] border border-[#E4E7EC] hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#0F4C81]" />
              <span className="hidden sm:inline">API 키 설정</span>
            </button>

            <button
              type="button"
              onClick={() => fetchLiveJobs()}
              disabled={loading}
              aria-label="새로고침"
              className="inline-flex items-center justify-center p-2 rounded-lg bg-white text-[#475467] border border-[#E4E7EC] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Warning banner if API key returned warnings */}
      {data.warnings.length > 0 && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-start gap-2 text-xs sm:text-sm text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Open API 알림: </span>
              {data.warnings.join(' / ')} (현재 기본 제공 데이터로 표시 중입니다)
            </div>
          </div>
        </div>
      )}

      {/* Region Quick Switcher Strip */}
      <div className="bg-white border-b border-[#E4E7EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRegionFilter('ALL');
                setDeadlineFilter('active');
              }}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                regionFilter === 'ALL' && deadlineFilter !== 'urgent'
                  ? 'bg-[#101828] text-white'
                  : 'bg-[#F7F8FA] text-[#475467] hover:bg-slate-200/70'
              }`}
            >
              전체 접수중 <span className="tabular-nums ml-1 opacity-80">{stats.total}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRegionFilter('경기도');
                setDeadlineFilter('active');
              }}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                regionFilter === '경기도'
                  ? 'bg-[#0F4C81] text-white'
                  : 'bg-[#F7F8FA] text-[#475467] hover:bg-slate-200/70'
              }`}
            >
              경기도 <span className="tabular-nums ml-1 opacity-80">{stats.gyeonggi}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRegionFilter('서울특별시');
                setDeadlineFilter('active');
              }}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                regionFilter === '서울특별시'
                  ? 'bg-[#0D7A5F] text-white'
                  : 'bg-[#F7F8FA] text-[#475467] hover:bg-slate-200/70'
              }`}
            >
              서울특별시 <span className="tabular-nums ml-1 opacity-80">{stats.seoul}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRegionFilter('ALL');
                setDeadlineFilter('urgent');
              }}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                deadlineFilter === 'urgent'
                  ? 'bg-[#D9480F] text-white'
                  : 'bg-orange-50 text-[#D9480F] hover:bg-orange-100'
              }`}
            >
              마감임박 (D-7) <span className="tabular-nums ml-1">{stats.urgent}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileFilterOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-[#E4E7EC] bg-white text-[#101828]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            상세 필터
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Filter Rail */}
        <aside
          className={`lg:col-span-3 space-y-5 ${
            mobileFilterOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 space-y-5 lg:sticky lg:top-22">
            {/* Search */}
            <div>
              <label
                htmlFor="job-search"
                className="block text-xs font-semibold text-[#475467] mb-2"
              >
                키워드 검색
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#475467] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="job-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="기관명, 직무, 시/구 입력"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F8FA] border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F4C81] focus:bg-white"
                />
              </div>
            </div>

            {/* Institution Category */}
            <div>
              <div className="text-xs font-semibold text-[#475467] mb-2 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5" />
                기관 유형
              </div>
              <div className="space-y-1.5">
                {INSTITUTION_CATEGORIES.map((cat) => (
                  <label
                    key={cat}
                    className="flex items-center gap-2 text-sm text-[#101828] cursor-pointer py-0.5"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCategories.includes(cat)}
                      onChange={() => toggleCategory(cat)}
                      className="rounded border-slate-300 text-[#0F4C81] focus:ring-[#0F4C81]"
                    />
                    <span className="truncate">{cat}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Job Field */}
            <div>
              <div className="text-xs font-semibold text-[#475467] mb-2 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5" />
                직무 분야
              </div>
              <div className="flex flex-wrap gap-1.5">
                {JOB_FIELDS.map((field) => {
                  const active = selectedFields.includes(field);
                  return (
                    <button
                      key={field}
                      type="button"
                      onClick={() => toggleField(field)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                          : 'bg-[#F7F8FA] text-[#475467] border-[#E4E7EC] hover:bg-slate-100'
                      }`}
                    >
                      {field}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Deadline & Sort */}
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E4E7EC]">
              <div>
                <label className="block text-xs font-semibold text-[#475467] mb-1">
                  접수 상태
                </label>
                <select
                  value={deadlineFilter}
                  onChange={(e) =>
                    setDeadlineFilter(e.target.value as 'active' | 'urgent' | 'all')
                  }
                  className="w-full text-xs py-1.5 px-2 bg-[#F7F8FA] border border-[#E4E7EC] rounded-md"
                >
                  <option value="active">접수중</option>
                  <option value="urgent">마감임박(7일)</option>
                  <option value="all">마감 포함</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#475467] mb-1">
                  정렬
                </label>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'deadline' | 'latest' | 'headcount')
                  }
                  className="w-full text-xs py-1.5 px-2 bg-[#F7F8FA] border border-[#E4E7EC] rounded-md"
                >
                  <option value="deadline">마감임박순</option>
                  <option value="latest">최신공고순</option>
                  <option value="headcount">모집인원순</option>
                </select>
              </div>
            </div>

            {/* Official Portals */}
            <div className="pt-3 border-t border-[#E4E7EC]">
              <div className="text-xs font-semibold text-[#475467] mb-2">
                공식 채용 포털 바로가기
              </div>
              <ul className="space-y-1.5">
                {OFFICIAL_PORTALS.map((portal) => (
                  <li key={portal.url}>
                    <a
                      href={portal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between text-xs text-[#475467] hover:text-[#0F4C81] py-0.5"
                    >
                      <span>{portal.name}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        {/* Right Posting Ledger */}
        <section className="lg:col-span-9 space-y-3">
          <div className="flex items-center justify-between text-sm text-[#475467] px-1">
            <span>
              검색 결과{' '}
              <strong className="text-[#101828] tabular-nums">
                {filteredJobs.length}
              </strong>
              건
              {onlyBookmarks && ' (관심 공고만 보기)'}
            </span>
            {(selectedCategories.length > 0 ||
              selectedFields.length > 0 ||
              query ||
              onlyBookmarks ||
              regionFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setRegionFilter('ALL');
                  setSelectedCategories([]);
                  setSelectedFields([]);
                  setDeadlineFilter('active');
                  setOnlyBookmarks(false);
                }}
                className="text-xs text-[#0F4C81] hover:underline cursor-pointer"
              >
                필터 초기화
              </button>
            )}
          </div>

          {filteredJobs.length === 0 ? (
            <div className="bg-white border border-[#E4E7EC] rounded-xl p-10 text-center space-y-2">
              <p className="text-base font-semibold text-[#101828]">
                조건에 맞는 공무직 채용공고가 없습니다.
              </p>
              <p className="text-sm text-[#475467]">
                검색어나 지역·직무 필터를 조정하거나 마감 포함 옵션을 확인해 보세요.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#E4E7EC] overflow-hidden">
              {filteredJobs.map((job) => {
                const days = getDaysRemaining(job.endDate);
                const dday = formatDday(days);
                const bookmarked = bookmarks.includes(job.id);

                return (
                  <article
                    key={job.id}
                    onClick={() => setSelectedJob(job)}
                    className="p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold tabular-nums ${
                            dday.closed
                              ? 'bg-slate-100 text-slate-500'
                              : dday.urgent
                              ? 'bg-orange-100 text-[#D9480F]'
                              : 'bg-blue-50 text-[#0F4C81]'
                          }`}
                        >
                          {dday.label}
                        </span>

                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                            job.region === '경기도'
                              ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
                              : 'bg-[#0D7A5F]/10 text-[#0D7A5F]'
                          }`}
                        >
                          {job.region}
                        </span>

                        <span className="text-xs font-medium text-[#475467]">
                          {job.institution}
                        </span>
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs text-[#475467]">{job.jobField}</span>
                      </div>

                      <h2 className="text-base font-semibold text-[#101828] leading-snug">
                        {job.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475467]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {job.subRegion}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          모집 {job.headcount}명
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          {job.startDate} ~ {job.endDate}
                        </span>
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => toggleBookmark(job.id, e)}
                        aria-label={bookmarked ? '관심 공고 해제' : '관심 공고 등록'}
                        className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                          bookmarked
                            ? 'bg-amber-50 border-amber-200 text-amber-600'
                            : 'bg-white border-[#E4E7EC] text-slate-400 hover:text-slate-600'
                        }`}
                      >
                        <Bookmark
                          className={`w-4 h-4 ${bookmarked ? 'fill-current' : ''}`}
                        />
                      </button>
                      <span className="text-[11px] text-[#475467]">
                        {job.source}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Detail Slide-over Drawer */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="w-full max-w-xl bg-white h-full overflow-y-auto p-6 shadow-xl flex flex-col justify-between gap-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        selectedJob.region === '경기도'
                          ? 'bg-[#0F4C81]/10 text-[#0F4C81]'
                          : 'bg-[#0D7A5F]/10 text-[#0D7A5F]'
                      }`}
                    >
                      {selectedJob.region}
                    </span>
                    <span className="text-xs text-[#475467]">
                      {selectedJob.institutionCategory}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#101828] leading-snug">
                    {selectedJob.title}
                  </h2>
                  <p className="text-sm font-medium text-[#0F4C81]">
                    {selectedJob.institution}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedJob(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-[#F7F8FA] p-4 rounded-xl border border-[#E4E7EC] text-sm">
                <div>
                  <div className="text-xs text-[#475467]">고용형태</div>
                  <div className="font-semibold text-[#101828]">
                    {selectedJob.employmentType}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#475467]">모집인원 / 분야</div>
                  <div className="font-semibold text-[#101828] tabular-nums">
                    {selectedJob.headcount}명 · {selectedJob.jobField}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#475467]">근무지</div>
                  <div className="font-semibold text-[#101828]">
                    {selectedJob.subRegion}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#475467]">접수기간</div>
                  <div className="font-semibold text-[#101828] tabular-nums">
                    {selectedJob.startDate} ~ {selectedJob.endDate}
                  </div>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <h3 className="font-semibold text-[#101828] mb-1.5">보수 수준</h3>
                  <p className="text-[#475467] leading-relaxed">
                    {selectedJob.salaryInfo}
                  </p>
                </div>

                <div>
                  <h3 className="font-semibold text-[#101828] mb-1.5">
                    응시자격 및 우대사항
                  </h3>
                  <ul className="space-y-1.5">
                    {selectedJob.requirements.map((req, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-[#475467]">
                        <CheckCircle2 className="w-4 h-4 text-[#0D7A5F] shrink-0 mt-0.5" />
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold text-[#101828] mb-1.5">근무조건</h3>
                  <p className="text-[#475467] leading-relaxed">
                    {selectedJob.workConditions}
                  </p>
                </div>

                <div>
                  <h3 className="font-semibold text-[#101828] mb-1.5">접수방법</h3>
                  <p className="text-[#475467]">{selectedJob.applyMethod}</p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#E4E7EC] flex items-center gap-3">
              <button
                type="button"
                onClick={() => toggleBookmark(selectedJob.id)}
                className="px-4 py-2.5 rounded-lg border border-[#E4E7EC] text-sm font-medium text-[#101828] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    bookmarks.includes(selectedJob.id)
                      ? 'fill-amber-500 text-amber-500'
                      : ''
                  }`}
                />
                {bookmarks.includes(selectedJob.id) ? '저장됨' : '관심 공고 저장'}
              </button>
              <a
                href={selectedJob.detailUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 text-center px-4 py-2.5 rounded-lg bg-[#0F4C81] text-white text-sm font-semibold hover:bg-[#0c3d68] inline-flex items-center justify-center gap-1.5"
              >
                원본 공고 사이트 이동
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* API Key Modal */}
      {apiModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setApiModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#101828]">
                공공 Open API 연동 설정
              </h2>
              <button
                type="button"
                onClick={() => setApiModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-[#475467] leading-relaxed">
              경기데이터드림(잡아바) 또는 공공데이터포털(알리오) 인증키를 입력하면
              실시간 공무직 채용공고를 자동으로 경기·서울 지역으로 필터링해 불러옵니다.
              키는 브라우저(localStorage)에만 저장됩니다.
            </p>

            <form onSubmit={saveApiKeys} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#101828] mb-1">
                  경기데이터드림 Open API 인증키 (data.gg.go.kr)
                </label>
                <input
                  type="text"
                  value={ggDataKey}
                  onChange={(e) => setGgDataKey(e.target.value)}
                  placeholder="인증키 입력 (미입력 시 데모 데이터 사용)"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#101828] mb-1">
                  공공데이터포털 알리오 서비스키 (data.go.kr)
                </label>
                <input
                  type="text"
                  value={dataGoKrKey}
                  onChange={(e) => setDataGoKrKey(e.target.value)}
                  placeholder="Decoding 서비스키 입력"
                  className="w-full px-3 py-2 text-sm border border-[#E4E7EC] rounded-lg focus:outline-none focus:border-[#0F4C81]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setGgDataKey('');
                    setDataGoKrKey('');
                  }}
                  className="px-3.5 py-2 rounded-lg text-sm text-[#475467] hover:bg-slate-100 cursor-pointer"
                >
                  초기화
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#0F4C81] text-white hover:bg-[#0c3d68] cursor-pointer"
                >
                  저장 후 실시간 조회
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
