// @third-party
import { SpeedInsights } from '@vercel/speed-insights/next';

// @project
import GTag from './GTag';
import MicrosoftClarity from './MicrosoftClarity';

const clarityId = process.env.NEXT_PUBLIC_CLARITY_ID || '';
const gaId = process.env.NEXT_PUBLIC_ANALYTICS_ID || '';

/***************************  METRICS  ***************************/

export default function Metrics() {
  return (
    <>
      {/* Speed Insights solo está disponible en Vercel; en Coolify provocaría un 404. */}
      {process.env.VERCEL === '1' && <SpeedInsights />}
      {clarityId && <MicrosoftClarity clarityId={clarityId} />}
      {gaId && <GTag gaId={gaId} />}
    </>
  );
}

