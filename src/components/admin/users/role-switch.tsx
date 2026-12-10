"use client"

import { LuShieldCheck, LuShieldOff } from "react-icons/lu"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { adminSetRole } from "@/server/actions/admin-users"

/** For the super admin: makes a player an admin, or takes it away. */
export function RoleSwitch({ userId, name, isAdmin }: { userId: string; name: string; isAdmin: boolean }) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline">
          {isAdmin ? (
            <LuShieldOff data-icon="inline-start" aria-hidden />
          ) : (
            <LuShieldCheck data-icon="inline-start" aria-hidden />
          )}
          {isAdmin ? "Remove admin" : "Make admin"}
        </Button>
      }
      title={isAdmin ? `Remove ${name}'s admin access?` : `Make ${name} an admin?`}
      description={
        isAdmin
          ? "They'll lose access to the admin portal. They'll be signed out so the change applies right away."
          : "Admins can manage tournaments, brackets, payments, refunds and every player's profile. They'll be signed out so the change applies right away."
      }
      confirmLabel={isAdmin ? "Remove admin" : "Make admin"}
      destructive={isAdmin}
      successMessage={isAdmin ? `${name} is no longer an admin` : `${name} is now an admin`}
      onConfirm={() => adminSetRole({ userId, role: isAdmin ? "user" : "admin" })}
    />
  )
}
