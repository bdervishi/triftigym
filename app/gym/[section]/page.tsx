import { DemoDirectory } from "@/components/demo-directory";
export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <DemoDirectory key={section} section={section} />;
}
