import dynamic from 'next/dynamic';
import type { NextPage } from 'next';
import type { RigDesignerAppProps } from '../components/RigDesigner/RigDesignerApp';

const RigDesignerApp = dynamic<RigDesignerAppProps>(
  () => import('../components/RigDesigner/RigDesignerApp'),
  { ssr: false },
);

const RigDesignerPage: NextPage = () => <RigDesignerApp />;

export default RigDesignerPage;
