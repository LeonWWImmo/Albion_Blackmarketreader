// The switch "Start with Albion": a task in Windows' own task planner starts the program when the player signs in to
// Windows. It then sits next to the clock and waits for the game. The task has administrator rights, because
// listening needs them; so it starts a copy in the Program Files folder, where only an administrator can change it.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security;
using System.Security.Principal;
using System.Text;
using System.Windows.Forms;

namespace IslandReader
{
    static class Autostart
    {
        const string Name = "Blackmarketreader.com";
        /// <summary>How the task starts the program: no window, and nothing is listened to until Albion runs.</summary>
        public const string Quiet = "--quiet";

        static string Folder { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Name); } }
        static string Copy { get { return Path.Combine(Folder, "blackmarketreader.exe"); } }
        static bool IsCopy { get { return string.Equals(Application.ExecutablePath, Copy, StringComparison.OrdinalIgnoreCase); } }

        public static bool On
        {
            get { return File.Exists(Path.Combine(Environment.SystemDirectory, "Tasks", Name)); }
        }

        /// <summary>Whether it worked.</summary>
        public static bool Set(bool on)
        {
            try
            {
                if (on)
                {
                    Directory.CreateDirectory(Folder);
                    if (!IsCopy) File.Copy(Application.ExecutablePath, Copy, true);
                    string file = Path.Combine(Folder, "task.xml");
                    File.WriteAllText(file, Task(Copy, WindowsIdentity.GetCurrent().Name), Encoding.Unicode);
                    Plan("/Create /F /TN \"" + Name + "\" /XML \"" + file + "\"");
                    File.Delete(file);
                }
                else
                {
                    Plan("/Delete /F /TN \"" + Name + "\"");
                    if (!IsCopy && Directory.Exists(Folder)) Directory.Delete(Folder, true);
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return On == on;
        }

        /// <summary>On every start: a newer program than the copy takes its place; a copy nobody needs any more goes.</summary>
        public static void Tidy()
        {
            try
            {
                if (IsCopy || !File.Exists(Copy)) return;
                if (!On) Directory.Delete(Folder, true);
                else if (AssemblyName.GetAssemblyName(Copy).Version < Assembly.GetExecutingAssembly().GetName().Version) File.Copy(Application.ExecutablePath, Copy, true);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (BadImageFormatException) { }
        }

        static void Plan(string what)
        {
            var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "schtasks.exe"), what) { CreateNoWindow = true, UseShellExecute = false };
            using (Process p = Process.Start(start)) p.WaitForExit(15000);
        }

        internal static string Task(string exe, string user)
        {
            user = SecurityElement.Escape(user);
            return "<?xml version=\"1.0\" encoding=\"UTF-16\"?>\r\n<Task version=\"1.2\" xmlns=\"http://schemas.microsoft.com/windows/2004/02/mit/task\">"
                + "<RegistrationInfo><Description>Starts Blackmarketreader.com quietly, so it is there when you play Albion. The switch for it is in the program.</Description></RegistrationInfo>"
                + "<Triggers><LogonTrigger><UserId>" + user + "</UserId><Delay>PT15S</Delay></LogonTrigger></Triggers>"
                + "<Principals><Principal id=\"Author\"><UserId>" + user + "</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>"
                + "<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>"
                + "<ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>6</Priority></Settings>"
                + "<Actions Context=\"Author\"><Exec><Command>" + SecurityElement.Escape(exe) + "</Command><Arguments>" + Quiet + "</Arguments></Exec></Actions></Task>";
        }
    }
}
