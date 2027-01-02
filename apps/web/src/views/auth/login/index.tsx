import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useState } from "react";

import { authClient } from "@kan/auth/client";
import { env } from "@kan/shared/env";

import type { SocialProvidersProps } from "~/utils/social-providers";
import { Auth } from "~/components/AuthForm";
import { PageHead } from "~/components/PageHead";
import { FOR_YOU_URL } from "~/utils/forYou";
import { AuthLayout } from "../components/AuthLayout";

export default function LoginPage({ socialProviders }: SocialProvidersProps) {
  const router = useRouter();
  const isSignUpDisabled = env("NEXT_PUBLIC_DISABLE_SIGN_UP") === "true";
  const [isMagicLinkSent, setIsMagicLinkSent] = useState<boolean>(false);
  const [magicLinkRecipient, setMagicLinkRecipient] = useState<string>("");

  const redirect = useSearchParams().get("next");

  const handleMagicLinkSent = (value: boolean, recipient: string) => {
    setIsMagicLinkSent(value);
    setMagicLinkRecipient(recipient);
  };

  const { data } = authClient.useSession();

  if (data?.user.id) router.push(redirect ?? FOR_YOU_URL);

  return (
    <>
      <PageHead title={t`Login | kan`} />
      <AuthLayout
        title={isMagicLinkSent ? t`Check your inbox` : t`Welcome back`}
        footer={
          !isSignUpDisabled || redirect?.startsWith("/invite/") ? (
            <Trans>
              Don't have an account?{" "}
              <span className="font-medium text-light-1000 hover:underline dark:text-dark-1000">
                <Link href={redirect ? `/signup?next=${redirect}` : "/signup"}>
                  Sign up
                </Link>
              </span>
            </Trans>
          ) : undefined
        }
      >
        {isMagicLinkSent ? (
          <p className="text-center text-sm text-light-900 dark:text-dark-900">
            <Trans>
              Click on the link we've sent to {magicLinkRecipient} to sign in.
            </Trans>
          </p>
        ) : (
          <Auth
            callbackURL={redirect ?? FOR_YOU_URL}
            setIsMagicLinkSent={handleMagicLinkSent}
            socialProviders={socialProviders}
          />
        )}
      </AuthLayout>
    </>
  );
}
