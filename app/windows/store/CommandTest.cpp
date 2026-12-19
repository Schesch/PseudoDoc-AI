// Testet dieselbe COM-Klasse mit echten Shell-Auswahlen. Keine Aktivierung des
// Helfers, keine Registrierung und keine Dateiübertragung an die Anwendung.
#include <windows.h>
#include <shobjidl.h>
#include <shlobj.h>
#include <wrl.h>
#include <cstdio>
#include "Commands.h"

using Microsoft::WRL::ComPtr;
#define REQUIRE(expr) do { if (!(expr)) { std::fprintf(stderr, "Fehler in Zeile %d\n", __LINE__); return 1; } } while (0)

static int test(IClassFactory* factory, wchar_t** samples) {
    ComPtr<IExplorerCommand> menu;
    REQUIRE(SUCCEEDED(factory->CreateInstance(nullptr, IID_PPV_ARGS(&menu))));
    EXPCMDFLAGS flags;
    REQUIRE(SUCCEEDED(menu->GetFlags(&flags)) && (flags & ECF_HASSUBCOMMANDS));
    PWSTR title = nullptr;
    REQUIRE(SUCCEEDED(menu->GetTitle(nullptr, &title)) && wcscmp(title, L"PseudoDoc") == 0);
    CoTaskMemFree(title);
    PIDLIST_ABSOLUTE paths[3]{};
    for (unsigned i = 0; i < ARRAYSIZE(paths); i++)
        REQUIRE(SUCCEEDED(SHParseDisplayName(samples[i], nullptr, &paths[i], 0, nullptr)));
    PCIDLIST_ABSOLUTE view[] = {paths[0], paths[1], paths[2]};
    for (unsigned n = 1; n <= 3; ++n) {
        ComPtr<IShellItemArray> items;
        REQUIRE(SUCCEEDED(SHCreateShellItemArrayFromIDLists(n, view, &items)));
        EXPCMDSTATE state;
        REQUIRE(SUCCEEDED(menu->GetState(items.Get(), FALSE, &state)));
        REQUIRE(state == static_cast<EXPCMDSTATE>(n == 3 ? ECS_HIDDEN : ECS_ENABLED));
        if (n == 3) continue;
        ComPtr<IEnumExplorerCommand> actions;
        REQUIRE(SUCCEEDED(menu->EnumSubCommands(&actions)));
        for (ULONG i = 0; i < actionCount; ++i) {
            ComPtr<IExplorerCommand> command;
            REQUIRE(actions->Next(1, &command, nullptr) == S_OK);
            GUID expected, actual;
            REQUIRE(SUCCEEDED(CLSIDFromString(servers[i], &expected)));
            REQUIRE(SUCCEEDED(command->GetCanonicalName(&actual)) && IsEqualGUID(expected, actual));
            REQUIRE(SUCCEEDED(command->GetTitle(items.Get(), &title)));
            REQUIRE(!wcscmp(title, titles[i][0]) || !wcscmp(title, titles[i][1]) || !wcscmp(title, titles[i][2]));
            CoTaskMemFree(title);
        }
        ComPtr<IExplorerCommand> more;
        REQUIRE(actions->Next(1, &more, nullptr) == S_FALSE && !more);
        REQUIRE(actions->Reset() == S_OK && actions->Skip(actionCount - 1) == S_OK);
        ComPtr<IEnumExplorerCommand> clone;
        REQUIRE(actions->Clone(&clone) == S_OK && clone->Next(1, &more, nullptr) == S_OK);
        REQUIRE(clone->Skip(1) == S_FALSE);
    }
    for (auto path : paths) CoTaskMemFree(path);
    return 0;
}

int wmain(int argc, wchar_t** argv) {
    REQUIRE(argc == 5 && SUCCEEDED(CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED)));
    HMODULE dll = LoadLibraryExW(argv[1], nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32 | LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR);
    if (!dll) { std::fprintf(stderr, "Windows-Fehler %lu\n", GetLastError()); return 1; }
    const auto getClass = reinterpret_cast<decltype(&DllGetClassObject)>(GetProcAddress(dll, "DllGetClassObject"));
    const auto unload = reinterpret_cast<decltype(&DllCanUnloadNow)>(GetProcAddress(dll, "DllCanUnloadNow"));
    GUID cls;
    REQUIRE(getClass && unload && SUCCEEDED(CLSIDFromString(L"{" PD_ROOT "}", &cls)));
    ComPtr<IClassFactory> factory;
    REQUIRE(SUCCEEDED(getClass(cls, IID_PPV_ARGS(&factory))));
    REQUIRE(test(factory.Get(), argv + 2) == 0);
    factory.Reset();
    REQUIRE(unload() == S_OK);
    FreeLibrary(dll);
    CoUninitialize();
    std::puts("PDF, PDF + DOCX, gemischte Auswahl mit TXT und alle 5 Unterbefehle geprueft");
    return 0;
}
