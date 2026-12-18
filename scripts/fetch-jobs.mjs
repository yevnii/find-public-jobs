import fs from 'node:fs/promises';
import path from 'node:path';

const GYEONGGI_CITIES = [
  '경기', '수원', '성남', '용인', '고양', '부천', '화성', '안산', '안양',
  '남양주', '평택', '의정부', '시흥', '파주', '김포', '광명', '광주', '군포',
  '오산', '이천', '양주', '안성', '구리', '포천', '의왕', '하남', '여주',
  '양평', '동두천', '과천', '가평', '연천', '판교', '광교',
];

const SEOUL_KEYWORDS = [
  '서울', '강남', '서초', '송파', '마포', '영등포', '종로', '중구', '용산',
  '성동', '광진', '동대문', '중랑', '성북', '강북', '도봉', '노원', '은평',
  '서대문', '양천', '강서', '구로', '금천', '동작', '관악', '강동',
];

const PUBLIC_WORKER_KEYWORDS = [
  '공무직', '무기계약', '공무직원', '상용직', '기능직', '청원경찰',
];

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
};

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectRegion(text) {
  if (GYEONGGI_CITIES.some((k) => text.includes(k))) return '경기도';
  if (SEOUL_KEYWORDS.some((k) => text.includes(k))) return '서울특별시';
  if (text.includes('수도권')) return '경기도';
  return null;
}

function inferJobField(text) {
  if (/시설|안전|전기|기계|소방|방호|경비|청사/.test(text)) return '시설·안전';
  if (/연구|기술|전산|IT|분석|실험|개발/.test(text)) return '연구·기술';
  if (/복지|상담|돌봄|요양|취업|보육|사회/.test(text)) return '복지·상담';
  if (/환경|미화|조리|위생|청소|영양/.test(text)) return '환경·조리';
  if (/운전|차량|수행|안내|주차|교통/.test(text)) return '운전·안내';
  return '행정·사무';
}

function formatDateStr(raw) {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const digits = String(raw).replace(/[^0-9]/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return String(raw).slice(0, 10);
}

function extractDateRange(text) {
  const matches = [...String(text).matchAll(/(20\d{2})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/g)];
  if (matches.length >= 2) {
    const start = `${matches[0][1]}-${matches[0][2].padStart(2, '0')}-${matches[0][3].padStart(2, '0')}`;
    const end = `${matches[1][1]}-${matches[1][2].padStart(2, '0')}-${matches[1][3].padStart(2, '0')}`;
    return { start, end };
  }
  if (matches.length === 1) {
    const end = `${matches[0][1]}-${matches[0][2].padStart(2, '0')}-${matches[0][3].padStart(2, '0')}`;
    return { start: new Date().toISOString().slice(0, 10), end };
  }
  const today = new Date();
  const nextWeek = new Date(today.getTime() + 7 * 86400000);
  return {
    start: today.toISOString().slice(0, 10),
    end: nextWeek.toISOString().slice(0, 10),
  };
}

function isPublicWorker(title, empType = '') {
  const combined = `${title} ${empType}`;
  return PUBLIC_WORKER_KEYWORDS.some((kw) => combined.includes(kw));
}

/**
 * 1. API 키 없이 잡알리오(job.alio.go.kr) 공개 채용목록 수집
 */
async function scrapeAlioPublic() {
  try {
    const res = await fetch('https://job.alio.go.kr/recruit.do?s_title=공무직', {
      headers: HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { jobs: [], warning: `잡알리오 HTTP ${res.status}` };
    const html = await res.text();
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const jobs = [];

    for (let i = 0; i < rows.length; i++) {
      const rowHtml = rows[i][1];
      const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
        stripTags(m[1])
      );
      if (cells.length < 4) continue;

      const rowText = cells.join(' ');
      const region = detectRegion(rowText);
      if (!region || !isPublicWorker(rowText)) continue;

      const linkMatch = /href="([^"]+)"/i.exec(rowHtml);
      const href = linkMatch?.[1]
        ? linkMatch[1].startsWith('http')
          ? linkMatch[1]
          : `https://job.alio.go.kr${linkMatch[1].startsWith('/') ? '' : '/'}${linkMatch[1]}`
        : 'https://job.alio.go.kr/recruit.do';

      const title = cells.find((c) => c.length > 10) || cells[1] || '공무직 채용공고';
      const inst = cells[0] && cells[0].length < 40 ? cells[0] : '공공기관';
      const dates = extractDateRange(rowText);

      jobs.push({
        id: `alio-web-${i}-${title.slice(0, 10)}`,
        title,
        institution: inst,
        institutionCategory: '중앙·국가 공공기관(경기·서울)',
        region,
        subRegion: `${region} 내 근무지`,
        employmentType: '공무직(무기계약직)',
        jobField: inferJobField(title),
        headcount: 1,
        salaryInfo: '기관 보수규정 준수 (알리오 공시 참조)',
        requirements: ['상세 응시자격은 원본 공고문 확인 필요', `${region} 근무 가능자`],
        workConditions: '공공기관 공무직(무기계약직)',
        startDate: dates.start,
        endDate: dates.end,
        source: '공공데이터포털(알리오)',
        detailUrl: href,
        applyMethod: '기관별 채용 홈페이지 온라인 접수',
      });
    }
    return { jobs };
  } catch (err) {
    return { jobs: [], warning: `잡알리오 수집 실패: ${err.message}` };
  }
}

/**
 * 2. API 키 없이 서울주택도시공사(SH) 공개 채용공고 수집
 */
async function scrapeShPublic() {
  try {
    const url =
      'https://www.i-sh.co.kr/main/lay2/program/S1T542C544/www/brd/m_259/list.do';
    const res = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { jobs: [], warning: `SH공사 HTTP ${res.status}` };
    const html = await res.text();
    const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const jobs = [];

    for (let i = 0; i < rows.length; i++) {
      const rowHtml = rows[i][1];
      const text = stripTags(rowHtml);
      if (!isPublicWorker(text)) continue;

      const titleMatch = /<a[^>]*>([\s\S]*?)<\/a>/i.exec(rowHtml);
      const title = stripTags(titleMatch?.[1] || '');
      if (!title) continue;

      const dates = extractDateRange(text);
      jobs.push({
        id: `sh-web-${i}-${title.slice(0, 10)}`,
        title,
        institution: '서울주택도시공사(SH)',
        institutionCategory: '서울특별시 투자·출연기관',
        region: '서울특별시',
        subRegion: '서울시 강남구 및 권역별 사업장',
        employmentType: '공무직(무기계약직)',
        jobField: inferJobField(title),
        headcount: 1,
        salaryInfo: '공사 공무직 보수규정 적용',
        requirements: ['상세 응시자격은 SH공사 채용공고 확인 필요'],
        workConditions: '주 5일 근무, 서울특별시 내 근무',
        startDate: dates.start,
        endDate: dates.end,
        source: '기관 자체공고',
        detailUrl: url,
        applyMethod: 'SH공사 채용 홈페이지 온라인 접수',
      });
    }
    return { jobs };
  } catch (err) {
    return { jobs: [], warning: `SH공사 수집 실패: ${err.message}` };
  }
}

/**
 * 3. (선택) Open API 키가 환경변수에 있을 경우 추가 수집
 */
async function fetchGyeonggiOpenApi(apiKey) {
  try {
    const url = `https://openapi.gg.go.kr/GGJOBABARECRUTPBLANC?KEY=${encodeURIComponent(
      apiKey
    )}&Type=json&pIndex=1&pSize=50`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { jobs: [] };
    const data = await res.json();
    const rows =
      data?.GGJOBABARECRUTPBLANC?.[1]?.row ?? data?.PublicJobInfo?.[1]?.row ?? [];
    if (!Array.isArray(rows)) return { jobs: [] };

    const jobs = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const title = String(row.PBLANC_TITLE || row.TITLE || '').trim();
      const inst = String(row.INST_NM || row.CMPNY_NM || '경기도 공공기관').trim();
      const region = detectRegion(`${row.WORK_REGION_NM || ''} ${inst} ${title}`) ?? '경기도';
      if (!title || !isPublicWorker(title, String(row.EMPLYM_TYPE_NM || ''))) continue;

      jobs.push({
        id: `gg-api-${i}-${title.slice(0, 12)}`,
        title,
        institution: inst,
        institutionCategory:
          region === '서울특별시' ? '서울특별시 투자·출연기관' : '경기도 산하 공공기관',
        region,
        subRegion: String(row.WORK_REGION_NM || '경기도 내 근무지'),
        employmentType: String(row.EMPLYM_TYPE_NM || '공무직(무기계약직)'),
        jobField: inferJobField(title),
        headcount: Number(row.RECRUT_NMPR_CNT || 1) || 1,
        salaryInfo: String(row.SALARY_CN || '기관 내규에 따름'),
        requirements: [
          '세부 응시자격은 잡아바 원본 공고문 확인 필요',
          `${region} 근무 가능자`,
        ],
        workConditions: '기관 취업규칙 및 공무직 관리규정 적용',
        startDate: formatDateStr(row.RECRUT_BEGIN_DE),
        endDate: formatDateStr(row.RECRUT_END_DE),
        source: '경기데이터드림(잡아바)',
        detailUrl: String(row.DETAIL_PAGE_URL || 'https://www.jobaba.net'),
        applyMethod: '잡아바 및 기관 지정 접수처',
      });
    }
    return { jobs };
  } catch {
    return { jobs: [] };
  }
}

async function main() {
  const outPath = path.resolve(process.cwd(), 'public/data/jobs.json');
  const collected = [];
  const sourcesUsed = [];
  const warnings = [];

  const [alioRes, shRes] = await Promise.all([scrapeAlioPublic(), scrapeShPublic()]);

  if (alioRes.warning) warnings.push(alioRes.warning);
  if (alioRes.jobs.length > 0) {
    collected.push(...alioRes.jobs);
    sourcesUsed.push('잡알리오(공개웹)');
  }

  if (shRes.warning) warnings.push(shRes.warning);
  if (shRes.jobs.length > 0) {
    collected.push(...shRes.jobs);
    sourcesUsed.push('SH공사(공개웹)');
  }

  const ggKey = process.env.GG_DATA_API_KEY?.trim();
  if (ggKey) {
    const ggRes = await fetchGyeonggiOpenApi(ggKey);
    if (ggRes.jobs.length > 0) {
      collected.push(...ggRes.jobs);
      sourcesUsed.push('경기데이터드림(Open API)');
    }
  }

  if (collected.length > 0) {
    const payload = {
      jobs: collected,
      mode: 'live',
      sourcesUsed,
      warnings,
      fetchedAt: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`Updated ${outPath} with ${collected.length} live jobs.`);
    return;
  }

  console.log(
    'No live jobs collected in this run; keeping existing public/data/jobs.json.'
  );
}

main();
