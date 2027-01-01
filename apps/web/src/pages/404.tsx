import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

import Button from "~/components/Button";
import { PageHead } from "~/components/PageHead";
import { AuthLayout } from "~/views/auth/components/AuthLayout";

export default function NotFoundPage() {
  return (
    <>
      <PageHead title={t`404 - Page Not Found | kan`} />
      <AuthLayout title={t`Page not found`}>
        <div className="flex flex-col items-center gap-8 text-center">
          <p className="text-sm text-pretty text-light-900 dark:text-dark-900">
            <Trans>
              The page you're looking for doesn't exist or has been moved.
            </Trans>
          </p>
          <Button href="/boards">
            <Trans>Go to boards</Trans>
          </Button>
        </div>
      </AuthLayout>
    </>
  );
}
