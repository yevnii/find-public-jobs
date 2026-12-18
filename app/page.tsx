import JobRadarClient from '@/components/JobRadarClient';
import { MOCK_JOBS } from '@/lib/mock-jobs';
import { JobsApiResponse } from '@/lib/types';

export default function HomePage() {
  const initialData: JobsApiResponse = {
    jobs: MOCK_JOBS,
    mode: 'demo',
    sourcesUsed: ['데모 데이터 (경기·서울 주요 공공기관)'],
    warnings: [],
    fetchedAt: new Date().toISOString(),
  };

  return <JobRadarClient initialData={initialData} />;
}
