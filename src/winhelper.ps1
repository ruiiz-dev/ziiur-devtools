# Finds the window that holds a console and brings it to the front. src/windows.js starts it once
# and sends one request per line: "find <id> <pid>" or "focus <id> <windowPid>".
# To pick the right Windows Terminal tab it gives that console a one-off title and looks for the
# tab that shows it. Tab titles are only compared with that mark: never stored or sent anywhere.
# Window contents are not read.
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class ZiiurWin {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Entry {
    public uint size, usage, pid; public IntPtr heap; public uint module, threads, parent; public int priority; public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe;
  }
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snap, ref Entry e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snap, ref Entry e);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool FlashWindow(IntPtr h, bool invert);

  // pid -> "parentPid|name"
  public static Dictionary<int, string> Processes() {
    var all = new Dictionary<int, string>();
    IntPtr snap = CreateToolhelp32Snapshot(2, 0);
    var e = new Entry(); e.size = (uint)Marshal.SizeOf(typeof(Entry));
    for (bool ok = Process32FirstW(snap, ref e); ok; ok = Process32NextW(snap, ref e))
      all[(int)e.pid] = e.parent + "|" + e.exe;
    CloseHandle(snap);
    return all;
  }
}
'@

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes

# The nearest ancestor with a visible window. Explorer means the walk left the console behind.
function Find-OwnerWindow([int]$start) {
  $all = [ZiiurWin]::Processes()
  $id = $start
  $child = 0
  for ($i = 0; $i -lt 14 -and $all.ContainsKey($id); $i++) {
    $parent, $name = $all[$id].Split('|')
    if ($name -eq 'explorer.exe') { return 0 }
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    # "window process : the process below it", which shares the console of that tab.
    if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { return "${id}:$child" }
    $child = $id
    $id = [int]$parent
  }
  return 0
}

# Selects the tab that belongs to a console. False when its title cannot be changed, for
# example because the owner renamed the tab.
function Select-ConsoleTab([IntPtr]$window, [int]$console) {
  [void][ZiiurWin]::FreeConsole()
  if (-not [ZiiurWin]::AttachConsole($console)) { return $false }
  try {
    $before = [Console]::Title
    $mark = "Ziiur-" + [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($window)
    $tabs = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::TabItem)
    try {
      for ($try = 0; $try -lt 8; $try++) {
        # Set again each time: a busy program rewrites its own title.
        [Console]::Title = $mark
        Start-Sleep -Milliseconds 60
        foreach ($tab in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabs)) {
          if ($tab.Current.Name.Contains($mark)) {
            $tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
            return $true
          }
        }
      }
      return $false
    } finally { [Console]::Title = $before }
  } finally { [void][ZiiurWin]::FreeConsole() }
}

function Show-OwnerWindow([int]$id) {
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if (-not $p -or $p.MainWindowHandle -eq [IntPtr]::Zero) { return 'gone' }
  $h = $p.MainWindowHandle
  if ([ZiiurWin]::IsIconic($h)) { [void][ZiiurWin]::ShowWindowAsync($h, 9) }
  [void][ZiiurWin]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 60
  if ([ZiiurWin]::GetForegroundWindow() -eq $h) { return 'ok' }
  # Windows only lets the process that last got input change the front window. Tapping Alt counts.
  [ZiiurWin]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [ZiiurWin]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][ZiiurWin]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 60
  if ([ZiiurWin]::GetForegroundWindow() -eq $h) { return 'ok' }
  [void][ZiiurWin]::FlashWindow($h, $true)
  return 'flash'
}

[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $verb, $request, $number = $line.Split(' ')
  try {
    if ($verb -eq 'find') { $answer = Find-OwnerWindow ([int]$number) }
    elseif ($verb -eq 'focus') {
      $owner, $console = $number.Split(':')
      $answer = Show-OwnerWindow ([int]$owner)
      $p = Get-Process -Id ([int]$owner) -ErrorAction SilentlyContinue
      if ($answer -ne 'gone' -and $p.ProcessName -eq 'WindowsTerminal') {
        $picked = $false
        try { $picked = Select-ConsoleTab $p.MainWindowHandle ([int]$console) } catch {}
        # 'window': the window opened, but its tab could not be picked.
        if (-not $picked -and $answer -eq 'ok') { $answer = 'window' }
      }
    }
    else { continue }
  } catch { $answer = 0 }
  [Console]::Out.WriteLine("$request $answer")
}
