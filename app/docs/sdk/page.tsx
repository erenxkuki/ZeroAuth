'use client';

import React, { useState } from 'react';
import { Check, Copy, Terminal, Shield, KeyRound, ArrowLeft, ArrowRight, Cpu } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SubdomainLink } from '@/components/subdomain-link';
import { SplitText } from '@/components/motion/split-text';

const CODE_EXAMPLES = {
  gui: `local CoreGui = game:GetService("CoreGui")
local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local localPlayer = Players.LocalPlayer

local httpRequest = request or http_request or (syn and syn.request) or (fluxus and fluxus.request)
assert(httpRequest, "ZeroAuth SDK: Executor HTTP request function unavailable.")

local PROJECT_ID = "proj_YOUR_ID"
local API_KEY = "za_live_YOUR_KEY"
local SCRIPT_ID = "scr_YOUR_SCRIPT_ID"

-- Create Key System ScreenGui
local ScreenGui = Instance.new("ScreenGui")
ScreenGui.Name = "ZeroAuthKeySystem"
ScreenGui.Parent = CoreGui

local Frame = Instance.new("Frame")
Frame.Size = UDim2.new(0, 420, 0, 260)
Frame.Position = UDim2.new(0.5, -210, 0.5, -130)
Frame.BackgroundColor3 = Color3.fromRGB(15, 15, 21)
Frame.BorderSizePixel = 0
Frame.Parent = ScreenGui

local UICorner = Instance.new("UICorner")
UICorner.CornerRadius = UDim.new(0, 12)
UICorner.Parent = Frame

local UIStroke = Instance.new("UIStroke")
UIStroke.Color = Color3.fromRGB(139, 92, 246)
UIStroke.Thickness = 1.5
UIStroke.Parent = Frame

local Title = Instance.new("TextLabel")
Title.Size = UDim2.new(1, 0, 0, 50)
Title.BackgroundTransparency = 1
Title.Font = Enum.Font.GothamBold
Title.Text = "ZeroAuth Key System"
Title.TextColor3 = Color3.fromRGB(255, 255, 255)
Title.TextSize = 18
Title.Parent = Frame

local TextBox = Instance.new("TextBox")
TextBox.Size = UDim2.new(0, 370, 0, 45)
TextBox.Position = UDim2.new(0.5, -185, 0, 70)
TextBox.BackgroundColor3 = Color3.fromRGB(21, 21, 27)
TextBox.BorderColor3 = Color3.fromRGB(35, 35, 45)
TextBox.Font = Enum.Font.Code
TextBox.PlaceholderText = "Enter your license key (ZA-XXXX-...)"
TextBox.PlaceholderColor3 = Color3.fromRGB(146, 146, 157)
TextBox.Text = ""
TextBox.TextColor3 = Color3.fromRGB(255, 255, 255)
TextBox.TextSize = 13
TextBox.Parent = Frame

local BoxCorner = Instance.new("UICorner")
BoxCorner.CornerRadius = UDim.new(0, 8)
BoxCorner.Parent = TextBox

local VerifyButton = Instance.new("TextButton")
VerifyButton.Size = UDim2.new(0, 370, 0, 45)
VerifyButton.Position = UDim2.new(0.5, -185, 0, 130)
VerifyButton.BackgroundColor3 = Color3.fromRGB(139, 92, 246)
VerifyButton.Font = Enum.Font.GothamBold
VerifyButton.Text = "Verify Key & Load Script"
VerifyButton.TextColor3 = Color3.fromRGB(255, 255, 255)
VerifyButton.TextSize = 14
VerifyButton.Parent = Frame

local BtnCorner = Instance.new("UICorner")
BtnCorner.CornerRadius = UDim.new(0, 8)
BtnCorner.Parent = VerifyButton

local StatusLabel = Instance.new("TextLabel")
StatusLabel.Size = UDim2.new(1, 0, 0, 30)
StatusLabel.Position = UDim2.new(0, 0, 0, 190)
StatusLabel.BackgroundTransparency = 1
StatusLabel.Font = Enum.Font.GothamMedium
StatusLabel.Text = "Status: Awaiting license key verification..."
StatusLabel.TextColor3 = Color3.fromRGB(146, 146, 157)
StatusLabel.TextSize = 12
StatusLabel.Parent = Frame

VerifyButton.MouseButton1Click:Connect(function()
    local key = TextBox.Text
    if key == "" then
        StatusLabel.Text = "Error: Please enter a valid license key."
        StatusLabel.TextColor3 = Color3.fromRGB(248, 113, 113)
        return
    end

    StatusLabel.Text = "Connecting to ZeroAuth Edge..."
    StatusLabel.TextColor3 = Color3.fromRGB(250, 204, 21)

    -- Generate stable HWID fingerprint
    local hwid = tostring(RbxAnalyticsService and RbxAnalyticsService:GetClientId() or localPlayer.UserId)

    local success, response = pcall(function()
        return httpRequest({
            Url = "https://api.zeroauth.qd.je/api/v1/scripts/" .. SCRIPT_ID,
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0"
            },
            Body = HttpService:JSONEncode({
                apiKey = API_KEY,
                licenseKey = key,
                hwid = hwid,
                raw = true
            })
        })
    end)

    if not success then
        StatusLabel.Text = "Network Error: Failed to reach API gateway."
        StatusLabel.TextColor3 = Color3.fromRGB(248, 113, 113)
        return
    end

    local data = HttpService:JSONDecode(response.Body)
    if data.valid then
        StatusLabel.Text = "Success! Loading protected script..."
        StatusLabel.TextColor3 = Color3.fromRGB(52, 211, 153)
        task.wait(0.6)
        ScreenGui:Destroy()
        loadstring(data.script.scriptContent)(data.runtimeVars)
    else
        StatusLabel.Text = "Rejected [" .. tostring(data.errorCode) .. "]: " .. tostring(data.message)
        StatusLabel.TextColor3 = Color3.fromRGB(248, 113, 113)
    end
end)`,

  single: `loadstring((request or http_request or (syn and syn.request) or (fluxus and fluxus.request))({
    Url = "https://api.zeroauth.qd.je/api/v1/scripts/scr_YOUR_ID",
    Method = "POST",
    Headers = {
        ["Content-Type"] = "application/json",
        ["X-ZeroAuth-Client"] = "zeroauth-roblox/1.0"
    },
    Body = game:GetService("HttpService"):JSONEncode({
        apiKey = "za_live_YOUR_KEY",
        licenseKey = getgenv().ZA_KEY or "USER_KEY_HERE",
        hwid = tostring(RbxAnalyticsService and RbxAnalyticsService:GetClientId() or "FALLBACK_HWID"),
        raw = true
    })
}).Body)()`,

  session: `local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local RbxAnalyticsService = game:GetService("RbxAnalyticsService")
local httpRequest = request or http_request or (syn and syn.request) or (fluxus and fluxus.request)
assert(httpRequest, "ZeroAuth: HTTP request function unavailable.")

local API_BASE = "https://api.zeroauth.qd.je"
local API_KEY = "za_live_YOUR_KEY"
local LICENSE_KEY = getgenv().ZA_KEY or "ZA-XXXX-XXXX-XXXX-XXXX"

-- Detect Roblox executor library type automatically
local executorName = "Lua Client"
pcall(function()
    if identifyexecutor then executorName = tostring(identifyexecutor())
    elseif getexecutorname then executorName = tostring(getexecutorname()) end
end)

local hwid = tostring(RbxAnalyticsService and RbxAnalyticsService:GetClientId() or Players.LocalPlayer.UserId)
local username = Players.LocalPlayer and Players.LocalPlayer.Name or "RobloxPlayer"

-- 1. Open Live ZeroAuth Session (receives rotating challengeToken & HMAC signature)
local startRes = HttpService:JSONDecode(httpRequest({
    Url = API_BASE .. "/api/v1/sessions",
    Method = "POST",
    Headers = {
        ["Content-Type"] = "application/json",
        ["Authorization"] = "Bearer " .. API_KEY,
        ["X-ZeroAuth-Client"] = "zeroauth-roblox/2.0"
    },
    Body = HttpService:JSONEncode({
        action = "connect",
        username = username,
        executor = executorName,
        licenseKey = LICENSE_KEY,
        hwid = hwid
    })
}).Body)

assert(startRes.ok, "ZeroAuth Session Failed: " .. tostring(startRes.message))
local sessionId = startRes.sessionId
local intervalSec = startRes.heartbeatIntervalSec or 20

-- 2. Background Heartbeat Loop (listens for rotating challenges & remote admin_disconnect)
task.spawn(function()
    while sessionId do
        task.wait(intervalSec)
        local ok, hbRaw = pcall(function()
            return httpRequest({
                Url = API_BASE .. "/api/v1/sessions",
                Method = "POST",
                Headers = {
                    ["Content-Type"] = "application/json",
                    ["Authorization"] = "Bearer " .. API_KEY
                },
                Body = HttpService:JSONEncode({
                    action = "heartbeat",
                    sessionId = sessionId,
                    executor = executorName
                })
            })
        end)
        if ok and hbRaw and hbRaw.Body then
            local hb = HttpService:JSONDecode(hbRaw.Body)
            if hb.action == "admin_disconnect" or hb.active == false then
                sessionId = nil
                if Players.LocalPlayer then
                    Players.LocalPlayer:Kick("ZeroAuth: " .. tostring(hb.message or "Session closed"))
                end
                break
            end
        end
    end
end)`,
};

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard fail
    }
  };

  return (
    <div className="rounded-xl border border-[#23232D] bg-[#080808] overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#23232D] bg-[#15151B] px-4 py-2.5">
        <span className="font-mono text-xs text-[#92929D] truncate pr-2">{label || 'Luau Script'}</span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 text-xs text-[#92929D] hover:text-white transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 text-xs leading-relaxed text-[#E4E4EB] font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function SdkDocsPage() {
  const [tab, setTab] = useState<'gui' | 'single' | 'session'>('gui');

  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1">
        <div className="mx-auto max-w-5xl px-6 py-12">
          <div className="space-y-6">
            <div className="flex items-center gap-2 text-xs font-medium text-[#A855F7]">
              <Cpu className="h-4 w-4" />
              <span>ZeroAuth SDK &amp; Client Integration Guide</span>
            </div>

            <SplitText
              as="h1"
              text="Integrating ZeroAuth SDK Into Your Script Key System"
              className="text-3xl font-bold tracking-tight text-white md:text-4xl"
            />

            <p className="text-base leading-relaxed text-[#92929D]">
              This dedicated SDK guide explains how to integrate ZeroAuth key validation and script delivery into your own Roblox script hubs, UI libraries (Rayfield, Linoria, etc.), or custom key verification interfaces.
            </p>

            <div className="grid gap-6 md:grid-cols-3 pt-4">
              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                  <KeyRound className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-white">1. Key &amp; HWID Check</h3>
                <p className="text-xs text-[#92929D]">
                  Sends user key and hardware fingerprint to <code className="font-mono text-[#A855F7]">api.zeroauth.qd.je</code>.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                  <Shield className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-white">2. Anti-Fetch Shield</h3>
                <p className="text-xs text-[#92929D]">
                  Protects your source code from automated scrapers and direct GET dumps.
                </p>
              </div>

              <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-5 space-y-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                  <Terminal className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold text-white">3. Secure Loadstring</h3>
                <p className="text-xs text-[#92929D]">
                  Executes the encrypted Lua/Luau payload dynamically upon successful validation.
                </p>
              </div>
            </div>

            {/* SDK Code Snippet Selector */}
            <div className="pt-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-xl font-bold text-white">Interactive SDK Integration Code</h2>
                <div className="flex items-center gap-1 rounded-lg border border-[#23232D] bg-[#101014] p-1">
                  <button
                    type="button"
                    onClick={() => setTab('gui')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      tab === 'gui' ? 'bg-[#8B5CF6] text-white' : 'text-[#92929D] hover:text-white'
                    }`}
                  >
                    Custom Key System GUI
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('single')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      tab === 'single' ? 'bg-[#8B5CF6] text-white' : 'text-[#92929D] hover:text-white'
                    }`}
                  >
                    Single-Line Loader
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('session')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      tab === 'session' ? 'bg-[#8B5CF6] text-white' : 'text-[#92929D] hover:text-white'
                    }`}
                  >
                    Live Session &amp; Heartbeat
                  </button>
                </div>
              </div>

              <CodeBlock
                label={
                  tab === 'gui'
                    ? 'Roblox Luau Custom Key System GUI & SDK Integration'
                    : tab === 'single'
                      ? 'ZeroAuth Single-Line Secure Loadstring'
                      : 'ZeroAuth Live Session Heartbeat & Remote Kick (Anti-Hook)'
                }
                code={CODE_EXAMPLES[tab]}
              />
            </div>

            {/* Integration Steps Explanation */}
            <div className="rounded-xl border border-[#23232D] bg-[#15151B] p-8 space-y-6 mt-10">
              <h2 className="text-xl font-bold text-white">Step-by-Step Integration Instructions</h2>
              
              <div className="space-y-4 text-sm text-[#D4D4DC]">
                <div className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/20 font-mono text-xs font-bold text-[#A855F7]">
                    1
                  </span>
                  <div>
                    <h3 className="font-semibold text-white">Configure your Project &amp; Script ID</h3>
                    <p className="text-xs text-[#92929D] mt-1">
                      Replace <code className="font-mono text-[#A855F7]">proj_YOUR_ID</code>, <code className="font-mono text-[#A855F7]">za_live_YOUR_KEY</code>, and <code className="font-mono text-[#A855F7]">scr_YOUR_SCRIPT_ID</code> with credentials from your ZeroAuth Dashboard.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/20 font-mono text-xs font-bold text-[#A855F7]">
                    2
                  </span>
                  <div>
                    <h3 className="font-semibold text-white">Executor HTTP Compatibility</h3>
                    <p className="text-xs text-[#92929D] mt-1">
                      The SDK automatically detects standard Roblox executor request functions (<code className="font-mono">request</code>, <code className="font-mono">syn.request</code>, <code className="font-mono">fluxus.request</code>) across Synapse X, ScriptWare, Fluxus, Delta, and Hydrogen.
                    </p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/20 font-mono text-xs font-bold text-[#A855F7]">
                    3
                  </span>
                  <div>
                    <h3 className="font-semibold text-white">Handling API Responses &amp; Error Codes</h3>
                    <p className="text-xs text-[#92929D] mt-1">
                      If <code className="font-mono text-[#34D399]">data.valid == true</code>, the SDK securely destroys the key input GUI and executes the returned script payload via <code className="font-mono">loadstring</code>. If invalid, the exact error code (<code className="font-mono text-[#F87171]">ZA_KEY_EXPIRED</code>, <code className="font-mono text-[#F87171]">ZA_HWID_MISMATCH</code>, etc.) is displayed in real-time.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#23232D] flex items-center justify-between">
                <SubdomainLink
                  href="/docs"
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#92929D] hover:text-white transition-colors"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back to Main Docs</span>
                </SubdomainLink>
                <SubdomainLink
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-medium text-white hover:bg-[#7C3AED] transition-colors"
                >
                  <span>Open Console</span>
                  <ArrowRight className="h-4 w-4" />
                </SubdomainLink>
              </div>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
