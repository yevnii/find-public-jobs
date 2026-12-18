export type Region = '경기도' | '서울특별시';

export type InstitutionCategory =
  | '경기도 산하 공공기관'
  | '서울특별시 투자·출연기관'
  | '중앙·국가 공공기관(경기·서울)';

export type JobField =
  | '행정·사무'
  | '시설·안전'
  | '연구·기술'
  | '복지·상담'
  | '환경·조리'
  | '운전·안내';

export type DataSourceType =
  | '경기데이터드림(잡아바)'
  | '공공데이터포털(알리오)'
  | '기관 자체공고'
  | '데모 데이터';

export interface JobPosting {
  id: string;
  title: string;
  institution: string;
  institutionCategory: InstitutionCategory;
  region: Region;
  subRegion: string;
  employmentType: string;
  jobField: JobField;
  headcount: number;
  salaryInfo: string;
  requirements: string[];
  workConditions: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  source: DataSourceType;
  detailUrl: string;
  applyMethod: string;
}

export interface ApiKeysConfig {
  ggDataKey?: string;
  dataGoKrKey?: string;
}

export interface JobsApiResponse {
  jobs: JobPosting[];
  mode: 'live' | 'hybrid' | 'demo';
  sourcesUsed: string[];
  warnings: string[];
  fetchedAt: string;
}
