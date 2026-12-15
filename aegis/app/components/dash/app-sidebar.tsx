'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BrainCircuit, Crown, MonitorDot, Wrench } from 'lucide-react'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { Logo } from '../ui'
import { usePoll } from './shared'

const VIEWS = [
  { href: '/control-room', label: 'Control room', who: 'Ravi · supervisor', icon: MonitorDot },
  { href: '/maintenance', label: 'Maintenance', who: 'Asha · engineer', icon: Wrench },
  { href: '/command', label: "Doom's command", who: 'Doom · owner', icon: Crown },
]

export function AppSidebar() {
  const path = usePathname()
  const { data } = usePoll<{ engine: { scenario: string; live: boolean } }>('/api/readings?machine=P12', 3000)
  const ai = usePoll<{ ready: boolean; model: string }>('/api/ai', 10000).data
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-1 py-1.5">
          <Logo size={28} />
          <div className="leading-tight group-data-[collapsible=icon]:hidden">
            <div className="text-sm font-semibold tracking-wide">AEGIS</div>
            <div className="text-[11px] text-muted-foreground">Doombot forge · 40 machines</div>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Views</SidebarGroupLabel>
          <SidebarMenu>
            {VIEWS.map(v => (
              <SidebarMenuItem key={v.href}>
                <SidebarMenuButton isActive={path === v.href} tooltip={v.label} size="lg" render={<Link href={v.href} />}>
                  <v.icon />
                  <div className="grid leading-tight">
                    <span>{v.label}</span>
                    <span className="text-[11px] text-muted-foreground">{v.who}</span>
                  </div>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 text-xs group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-2 rounded-md border px-2 py-1.5">
          <span className={`size-2 rounded-full ${data?.engine.live ? 'animate-pulse bg-emerald-400' : 'bg-red-500'}`} />
          <span>Engine {data?.engine.live ? 'live' : 'offline'}</span>
          <span className="ml-auto font-mono text-muted-foreground">{data?.engine.scenario ?? '…'}</span>
        </div>
        <div className="flex items-center gap-2 rounded-md border px-2 py-1.5">
          <BrainCircuit className="size-3.5 text-emerald-400" />
          <span>{ai?.ready ? 'Gemini connected' : 'Gemini: no key'}</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
