import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import RemovedPagesView from "~/views/board/removed-pages";

const RemovedTemplatePagesPage: NextPageWithLayout = () => {
  return (
    <>
      <RemovedPagesView isTemplate />
      <Popup />
    </>
  );
};

RemovedTemplatePagesPage.getLayout = (page) => getDashboardLayout(page);

export default RemovedTemplatePagesPage;
