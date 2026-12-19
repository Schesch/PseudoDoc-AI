// Explorer übergibt die gesamte Auswahl als IShellItemArray. Keine Dokumentpfade
// in Kommandozeilen, temporären Dateien oder der Registrierung.
using System;
using System.Collections.Specialized;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;
#if STORE
using Windows.ApplicationModel;
#endif

[assembly: AssemblyTitle("PseudoDoc Explorer")]
[assembly: AssemblyProduct("PseudoDoc Desktop")]
[assembly: AssemblyCompany("Dr. Alex Laimer")]
[assembly: AssemblyVersion("0.3.0.1")]
[assembly: AssemblyInformationalVersion("0.3.0-alpha.1")]

[ComVisible(true), Guid("7F9185B0-CB92-43C5-80A9-92277A4F7B54"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IExecuteCommand {
    void SetKeyState(uint key);
    void SetParameters([MarshalAs(UnmanagedType.LPWStr)] string args);
    void SetPosition(System.Drawing.Point point);
    void SetShowWindow(int mode);
    void SetNoShowUI(bool hidden);
    void SetDirectory([MarshalAs(UnmanagedType.LPWStr)] string path);
    void Execute();
}
[ComVisible(true), Guid("1C9CD5BB-98E9-4491-A60F-31AACC72B83C"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IObjectWithSelection {
    void SetSelection(IShellItemArray items);
    void GetSelection(ref Guid iid, out IntPtr value);
}
[ComImport, Guid("B63EA76D-1F85-456F-A19C-48159EFA858B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellItemArray {
    void BindToHandler();
    void GetPropertyStore();
    void GetPropertyDescriptionList();
    void GetAttributes();
    void GetCount(out uint count);
    void GetItemAt(uint index, out IShellItem item);
}
[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellItem {
    void BindToHandler();
    void GetParent();
    void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string name);
}
[ComVisible(true), Guid("00000001-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IClassFactory {
    void CreateInstance(IntPtr outer, ref Guid iid, out IntPtr obj);
    void LockServer(bool locked);
}
[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public sealed class Factory : IClassFactory {
    public void CreateInstance(IntPtr outer, ref Guid iid, out IntPtr obj) {
        if (outer != IntPtr.Zero) throw new COMException("Aggregation", unchecked((int)0x80040110));
        Query(new Command(), ref iid, out obj);
    }
    public static void Query(object value, ref Guid iid, out IntPtr result) {
        IntPtr unk = Marshal.GetIUnknownForObject(value);
        try { Marshal.ThrowExceptionForHR(Marshal.QueryInterface(unk, ref iid, out result)); }
        finally { Marshal.Release(unk); }
    }
    public void LockServer(bool locked) {}
}

[ComVisible(true), ClassInterface(ClassInterfaceType.None)]
public sealed class Command : IObjectWithSelection, IExecuteCommand {
    private IShellItemArray selection;
    public void SetSelection(IShellItemArray items) { selection = items; }
    public void GetSelection(ref Guid iid, out IntPtr value) { Factory.Query(selection, ref iid, out value); }
    public void SetKeyState(uint key) {}
    public void SetParameters(string args) {}
    public void SetPosition(System.Drawing.Point point) {}
    public void SetShowWindow(int mode) {}
    public void SetNoShowUI(bool hidden) {}
    public void SetDirectory(string path) {}
    public void Execute() {
        uint count;
        selection.GetCount(out count);
        if (count < 1) return;
        var payload = new StringBuilder(Program.Action + "\0" + count);
        // Über dem Limit nur die Anzahl übergeben. Die App meldet die Grenze.
        if (count <= 20) for (uint i = 0; i < count; ++i) {
            IShellItem item;
            selection.GetItemAt(i, out item);
            string path;
            try { item.GetDisplayName(0x80058000, out path); }
            catch (COMException) { path = ""; }
            payload.Append('\0').Append(Program.Available(path) ? path : "");
        }
        selection = null;
        Program.Send(Encoding.UTF8.GetBytes(payload.ToString()));
    }
}

internal static class Program {
#if STORE
    // Nur der Paket-Autostart. Entscheidungen des Benutzers bzw. der IT bleiben wirksam.
    static int Startup(string mode) {
        var task = StartupTask.GetAsync("PseudoDocLogin").AsTask().GetAwaiter().GetResult();
        if (mode == "--startup-enable" && task.State == StartupTaskState.Disabled)
            task.RequestEnableAsync().AsTask().GetAwaiter().GetResult();
        if (mode == "--startup-disable" && task.State == StartupTaskState.Enabled) task.Disable();
        if (mode != "--startup-status")
            task = StartupTask.GetAsync("PseudoDocLogin").AsTask().GetAwaiter().GetResult();
        // 0 aktiv, 2 bestätigt inaktiv, 1 für Fehler und unbekannte Zustände.
        switch (task.State) {
            case StartupTaskState.Enabled:
            case StartupTaskState.EnabledByPolicy: return 0;
            case StartupTaskState.Disabled:
            case StartupTaskState.DisabledByPolicy:
            case StartupTaskState.DisabledByUser: return 2;
            default: return 1;
        }
    }
#endif
    [DllImport("ole32.dll", PreserveSig=false)]
    static extern void CoRegisterClassObject(ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] object obj,
        uint context, uint flags, out uint cookie);
    [DllImport("ole32.dll")] static extern int CoRevokeClassObject(uint cookie);
    static readonly string[] actions = { "quick", "alias", "redact", "text", "edit" };
    public static string Action;
    static readonly ManualResetEvent done = new ManualResetEvent(false);

    public static bool Available(string path, bool directory = false) {
        try {
            if (path.Length < 3 || path[1] != ':' || path[2] != '\\' || path.IndexOf(':', 2) != -1) return false;
            var drive = new DriveInfo(path.Substring(0, 3));
            if (drive.DriveType != DriveType.Fixed && drive.DriveType != DriveType.Removable) return false;
            string current = drive.RootDirectory.FullName;
            if (directory && path.Length == 3) return Directory.Exists(path);
            foreach (var part in path.Substring(3).Split('\\')) {
                if (part == "" || part == "." || part == "..") return false;
                current = Path.Combine(current, part);
                // Reparse points, Offline, RecallOnOpen, RecallOnDataAccess
                if (((uint)File.GetAttributes(current) & 0x441400) != 0) return false;
            }
            return directory ? Directory.Exists(path) : File.Exists(path);
        } catch { return false; }
    }
    public static void Send(byte[] message) {
        string key = Guid.NewGuid().ToString("N");
        var acl = new PipeSecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, AccessControlType.Allow));
        // Node öffnet den Pipe-Client zum Lesen und Schreiben, auch beim reinen Empfang.
        var pipe = new NamedPipeServerStream("PseudoDoc-" + key, PipeDirection.InOut, 1, PipeTransmissionMode.Byte,
            PipeOptions.Asynchronous, 0, message.Length, acl);
        var app = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "PseudoDoc.exe");
        using (var started = Process.Start(new ProcessStartInfo(app, "--pseudodoc=" + key) {
            UseShellExecute = false, WorkingDirectory = AppDomain.CurrentDomain.BaseDirectory
        })) {}
        ThreadPool.QueueUserWorkItem(delegate {
            try {
                using (pipe) {
                    var wait = pipe.BeginWaitForConnection(null, null);
                    if (!wait.AsyncWaitHandle.WaitOne(30000)) return;
                    pipe.EndWaitForConnection(wait);
                    pipe.Write(message, 0, message.Length);
                    pipe.WaitForPipeDrain();
                }
            } catch (IOException) { ReportFailure(); }
            finally { done.Set(); }
        });
    }
    static void ReportFailure() {
        string lang = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        MessageBox.Show(lang == "de" ? "Auftrag nicht übergeben. Öffnen Sie die Dateien direkt in PseudoDoc." :
            lang == "it" ? "Invio non riuscito. Apri i file direttamente in PseudoDoc." :
            "Could not send this job. Open the files directly in PseudoDoc.",
            "PseudoDoc", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }
    [STAThread]
    static int Main(string[] args) {
        try {
#if STORE
            if (args.Length == 1 && (args[0] == "--startup-status" || args[0] == "--startup-enable" ||
                args[0] == "--startup-disable")) return Startup(args[0]);
#endif
            if (args.Length == 1 && args[0] == "--directory") {
                using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
                    return Available(input.ReadToEnd(), true) ? 0 : 1;
            }
            if (args.Length == 1 && args[0] == "--copy") {
                var files = new StringCollection();
                using (var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
                    files.AddRange(input.ReadToEnd().Split('\0'));
                if (files.Count < 1 || files.Count > 20) return 1;
                foreach (string file in files) if (!Available(file)) return 1;
                Clipboard.SetFileDropList(files);
                return 0;
            }
            if (args.Length == 0) return 1;
            int index = Array.IndexOf(actions, args[0]);
            if (index < 0) return 1;
            Action = actions[index];
#if STORE
            Guid id = new Guid("B74E93B6-2BA8-4A56-90F7-59D545208D8" + index);
#else
            Guid id = new Guid("0D597BC0-C99A-46B9-8022-80DCE0AC4ED" + index);
#endif
            uint cookie;
            Application.OleRequired();
            // REGCLS_SINGLEUSE trennt auch unmittelbar aufeinanderfolgende Aufträge.
            CoRegisterClassObject(ref id, new Factory(), 4, 0, out cookie);
            using (var timer = new System.Windows.Forms.Timer { Interval = 200 }) {
                var elapsed = Stopwatch.StartNew();
                timer.Tick += delegate {
                    if (done.WaitOne(0) || elapsed.Elapsed.TotalSeconds > 65) Application.ExitThread();
                };
                timer.Start();
                Application.Run();
            }
            CoRevokeClassObject(cookie);
            return 0;
        } catch {
            if (args.Length > 0 && Array.IndexOf(actions,args[0]) >= 0) ReportFailure();
            return 1;
        }
    }
}
