import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import RemovedPagesView from "~/views/board/removed-pages";

const RemovedPagesPage: NextPageWithLayout = () => {
  return (
    <>
      <RemovedPagesView />
      <Popup />
    </>
  );
};

RemovedPagesPage.getLayout = (page) => getDashboardLayout(page);

export default RemovedPagesPage;
