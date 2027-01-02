import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import ForYouView from "~/views/for-you";

const ForYouPage: NextPageWithLayout = () => {
  return (
    <>
      <ForYouView />
      <Popup />
    </>
  );
};

ForYouPage.getLayout = (page) => getDashboardLayout(page);

export default ForYouPage;
