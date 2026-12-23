// The signed-in user's legacy-review rights (doc 34, B04), from the same role
// permissions the server checks (Sales Order view / edit / approve, Payment
// approve, Settings approve) and whether they are Super Admin.
import { ACTIONS } from "../../../constants/permissions";
import { useAuth } from "../../../context/AuthContext";
import { useSalesAccess } from "../access";
import type { LegacyRights } from "../data/legacyReview";

export function useLegacyRights(): { rights: LegacyRights; me: string } {
  const { can } = useSalesAccess();
  const { user } = useAuth();
  return {
    me: user?.id ?? "",
    rights: {
      isSuperAdmin: user?.role?.slug === "super-admin",
      soView: can("sales-order", ACTIONS.VIEW), soEdit: can("sales-order", ACTIONS.EDIT), soApprove: can("sales-order", ACTIONS.APPROVE),
      paymentApprove: can("payment", ACTIONS.APPROVE), settingsApprove: can("settings", ACTIONS.APPROVE),
    },
  };
}
