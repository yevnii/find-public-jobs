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

function isPublicWorker(title, empType = '') {
  const combined = `${title} ${empType}`;
  return PUBLIC_WORKER_KEYWORDS.some((kw) => combined.includes(kw));
}

async function fetchGyeonggi(apiKey) {
  try {
    const url = `https://openapi.gg.go.kr/GGJOBABARECRUTPBLANC?KEY=${encodeURIComponent(
      apiKey
    )}&Type=json&pIndex=1&pSize=50`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { jobs: [], warning: `경기데이터드림 HTTP ${res.status}` };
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
  } catch (err) {
    return { jobs: [], warning: `경기데이터드림 연결 실패: ${err.message}` };
  }
}

async function fetchAlio(serviceKey) {
  try {
    const url = `https://apis.data.go.kr/1051000/recruitment/list?serviceKey=${encodeURIComponent(
      serviceKey
    )}&pageNo=1&numOfRows=50&resultType=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { jobs: [], warning: `알리오 API HTTP ${res.status}` };
    const data = await res.json();
    const items = data?.result ?? data?.response?.body?.items?.item ?? data?.data ?? [];
    if (!Array.isArray(items)) return { jobs: [] };

    const jobs = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const title = String(item.recrutPbancTtl || item.title || '').trim();
      const inst = String(item.instNm || '공공기관').trim();
      const workRgn = String(item.workRgnNmLst || item.workRgnNm || '');
      const empType = String(item.hireTypeNmLst || item.empType || '');
      const region = detectRegion(`${workRgn} ${inst} ${title}`);
      if (!region || !isPublicWorker(title, empType)) continue;

      jobs.push({
        id: `alio-api-${item.recrutPblntSn || i}`,
        title,
        institution: inst,
        institutionCategory: '중앙·국가 공공기관(경기·서울)',
        region,
        subRegion: workRgn || `${region} 내 사업장`,
        employmentType: empType || '공무직(무기계약직)',
        jobField: inferJobField(`${title} ${item.ncsCdNmLst || ''}`),
        headcount: Number(item.recrutNope || 1) || 1,
        salaryInfo: '기관 보수규정 준수 (알리오 공시 참조)',
        requirements: [
          item.acbgCondNmLst ? `학력조건: ${item.acbgCondNmLst}` : '블라인드 채용 (학력 무관)',
          `${workRgn || region} 근무 가능자`,
        ],
        workConditions: '공공기관 공무직(무기계약직) 정년 보장',
        startDate: formatDateStr(item.pbancBgngYmd),
        endDate: formatDateStr(item.pbancEndYmd),
        source: '공공데이터포털(알리오)',
        detailUrl: String(item.srcUrl || 'https://job.alio.go.kr/recruit.do'),
        applyMethod: '기관별 온라인 채용시스템 접수',
      });
    }
    return { jobs };
  } catch (err) {
    return { jobs: [], warning: `알리오 API 연결 실패: ${err.message}` };
  }
}

async function main() {
  const outPath = path.resolve(process.cwd(), 'public/data/jobs.json');
  const ggKey = process.env.GG_DATA_API_KEY?.trim();
  const alioKey = process.env.DATA_GO_KR_API_KEY?.trim();

  const liveJobs = [];
  const sourcesUsed = [];
  const warnings = [];

  if (ggKey) {
    const res = await fetchGyeonggi(ggKey);
    if (res.warning) warnings.push(res.warning);
    if (res.jobs.length > 0) {
      liveJobs.push(...res.jobs);
      sourcesUsed.push('경기데이터드림(잡아바)');
    }
  }

  if (alioKey) {
    const res = await fetchAlio(alioKey);
    if (res.warning) warnings.push(res.warning);
    if (res.jobs.length > 0) {
      liveJobs.push(...res.jobs);
      sourcesUsed.push('공공데이터포털(알리오)');
    }
  }

  if (liveJobs.length > 0) {
    const payload = {
      jobs: liveJobs,
      mode: 'live',
      sourcesUsed,
      warnings,
      fetchedAt: new Date().toISOString(),
    };
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`Updated ${outPath} with ${liveJobs.length} live jobs.`);
    return;
  }

  console.log('No live API keys or 0 live jobs returned; keeping existing static jobs.json.');
}

main();
