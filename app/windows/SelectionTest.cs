// Ruft die vom Setup registrierten COM-Objekte mit einer echten Shell-Auswahl auf.
// Die Testdateien entstehen ausschließlich im synthetischen Testordner.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Text;

[ComImport, Guid("B63EA76D-1F85-456F-A19C-48159EFA858B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellMenuSource {
    void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IContextMenu menu);
}
[ComImport, Guid("000214E4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IContextMenu {
    void QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
}
[ComImport, Guid("000214F4-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IContextMenu2 {
    void QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
    void InvokeCommand();
    void GetCommandString();
    void HandleMenuMsg(uint message, IntPtr param, IntPtr index);
}

internal static class SelectionTest {
    [DllImport("user32")] static extern IntPtr CreatePopupMenu();
    [DllImport("user32")] static extern bool DestroyMenu(IntPtr menu);
    [DllImport("user32")] static extern int GetMenuItemCount(IntPtr menu);
    [DllImport("user32")] static extern IntPtr GetSubMenu(IntPtr menu, int index);
    [DllImport("user32", CharSet=CharSet.Unicode)]
    static extern int GetMenuString(IntPtr menu, int index, StringBuilder label, int size, uint flags);
    static string Label(IntPtr menu, int index) {
        var text = new StringBuilder(256);
        GetMenuString(menu, index, text, 256, 0x400);
        return text.ToString().Replace("&","");
    }
    // Tatsächliches Shell-Menü für diese Auswahl im Speicher abfragen, ohne UI-Automatisierung.
    static void CheckMenu(IShellItemArray selection) {
        var handler = new Guid("3981E225-F559-11D3-8E3A-00C04F6837D5");
        var iid = typeof(IContextMenu).GUID;
        IContextMenu menu;
        ((IShellMenuSource)selection).BindToHandler(IntPtr.Zero, ref handler, ref iid, out menu);
        var popup = CreatePopupMenu();
        try {
            menu.QueryContextMenu(popup, 0, 1, 0x7fff, 0);
            for (int i = 0; i < GetMenuItemCount(popup); ++i) {
                if (!Label(popup,i).Contains("PseudoDoc")) continue;
                var sub = GetSubMenu(popup,i);
                // Das klassische Explorer-Menü füllt Kaskaden erst beim Öffnen.
                ((IContextMenu2)menu).HandleMenuMsg(0x117, sub, (IntPtr)i);
                Console.WriteLine(Label(popup,i) + " / " + GetMenuItemCount(sub));
                for (int j = 0; j < GetMenuItemCount(sub); j++) Console.WriteLine(Label(sub,j));
                if (GetMenuItemCount(sub) == 5) return;
            }
            throw new Exception("PseudoDoc-Untermenü unvollständig.");
        } finally { DestroyMenu(popup); }
    }
    [DllImport("shell32", CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHParseDisplayName(string name, IntPtr context, out IntPtr pidl, uint mask, IntPtr attrs);
    [DllImport("shell32", PreserveSig=false)]
    static extern void SHCreateShellItemArrayFromIDLists(uint count, IntPtr[] items, out IShellItemArray selection);
    [STAThread]
    static void Main(string[] args) {
        if (args[0] == "clipboard") {
            var files = Clipboard.GetFileDropList();
            foreach (string file in files) {
                if (!Path.GetFileName(file).Contains("_pseudodoc_redacted.")) throw new Exception();
                Console.WriteLine(Path.GetFileName(file));
            }
            return;
        }
        int index = Array.IndexOf(new[] {"quick", "alias", "redact", "text", "edit"}, args[0]);
        if ((index < 0 && args[0] != "menu") || args.Length < 2) throw new ArgumentException();
        var pidls = new IntPtr[args.Length - 1];
        try {
            for (int i = 0; i < pidls.Length; i++)
                SHParseDisplayName(Path.GetFullPath(args[i+1]), IntPtr.Zero, out pidls[i], 0, IntPtr.Zero);
            IShellItemArray selection;
            SHCreateShellItemArrayFromIDLists((uint)pidls.Length, pidls, out selection);
            if (args[0] == "menu") { CheckMenu(selection); return; }
            var id = new Guid("0D597BC0-C99A-46B9-8022-80DCE0AC4ED" + index);
            var command = Activator.CreateInstance(Type.GetTypeFromCLSID(id, true));
            ((IObjectWithSelection)command).SetSelection(selection);
            ((IExecuteCommand)command).Execute();
        } finally {
            foreach (IntPtr p in pidls) Marshal.FreeCoTaskMem(p);
        }
    }
}
