import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import { SettingsLayout } from "~/components/SettingsLayout";
import AgentSettings from "~/views/settings/AgentSettings";

const AgentSettingsPage: NextPageWithLayout = () => {
  return (
    <SettingsLayout currentTab="agents">
      <AgentSettings />
      <Popup />
    </SettingsLayout>
  );
};

AgentSettingsPage.getLayout = (page) => getDashboardLayout(page);

export default AgentSettingsPage;
