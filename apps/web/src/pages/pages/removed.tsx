import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import { useWorkspace } from "~/providers/workspace";
import RemovedPagesView from "~/views/board/removed-pages";
import { usePagesArea } from "~/views/pages/usePagesArea";

const RemovedFromPagesPage: NextPageWithLayout = () => {
  const { workspace } = useWorkspace();
  const { data: area } = usePagesArea(workspace.publicId);

  return (
    <>
      <RemovedPagesView
        area={{
          boardPublicId: area?.boardPublicId ?? "",
          workspacePublicId: workspace.publicId,
        }}
      />
      <Popup />
    </>
  );
};

RemovedFromPagesPage.getLayout = (page) => getDashboardLayout(page);

export default RemovedFromPagesPage;
