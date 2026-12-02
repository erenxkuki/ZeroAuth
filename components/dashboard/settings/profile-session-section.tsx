'use client';

import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/components/auth-context';

export function ProfileSessionSection() {
  const { user, profile, isAdmin, authBusy, updateProfileFields, signOutUser } =
    useAuth();

  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [company, setCompany] = useState(profile?.company || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfileFields(displayName, company);
      toast.success('Account settings updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSaveProfile}
        className="min-w-0 space-y-4 rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-7"
      >
        <h3 className="text-sm font-semibold text-white">Profile Details</h3>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
            Email Address
          </label>
          <Input disabled value={profile?.email || user?.email || ''} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Display Name
            </label>
            <Input
              required
              minLength={1}
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#D4D4DC]">
              Studio / Organization (optional)
            </label>
            <Input
              maxLength={80}
              placeholder="e.g. Northstar Tools"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={savingProfile}>
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </Button>
        </div>
      </form>

      <div className="min-w-0 flex flex-col justify-between rounded-xl border border-[#23232D] bg-[#15151B] p-4 sm:p-6 lg:col-span-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Session &amp; Role</h3>
          <div className="mt-4 space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[#92929D]">Access Tier</span>
              <span className="font-mono text-[#34D399]">Free Forever</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#92929D]">Role</span>
              <span className="font-mono capitalize text-[#A855F7]">
                {isAdmin ? 'Administrator' : 'Developer'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#92929D]">Auth Provider</span>
              <span className="text-white">Google Sign-In</span>
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-2 border-t border-[#23232D] pt-4">
          <p className="text-[11px] text-[#92929D]">
            End your current ZeroAuth console session on this device.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={authBusy}
            className="w-full gap-2 border-[#F87171]/30 text-[#F87171] hover:bg-[#F87171]/10 hover:text-[#FCA5A5]"
            onClick={async () => {
              try {
                await signOutUser();
                toast.success('Logged out successfully.');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Failed to log out.');
              }
            }}
          >
            <LogOut className="h-4 w-4" />
            <span>{authBusy ? 'Logging Out...' : 'Log Out'}</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
