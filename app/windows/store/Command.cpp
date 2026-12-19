// Windows 11 lädt nur dieses Menü im COM-Surrogat. Weder Dokumentinhalt noch
// Modell werden hier gelesen. Die Auswahl geht als IShellItemArray an den Helfer.
#include <windows.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <wrl.h>
#include "Commands.h"

using namespace Microsoft::WRL;
extern "C" IMAGE_DOS_HEADER __ImageBase;

static bool supported(IShellItemArray* items) noexcept {
    DWORD count = 0;
    if (!items || FAILED(items->GetCount(&count)) || !count) return false;
    // Bei zu großer Auswahl meldet die App die Grenze, ohne Pfade zu übernehmen.
    const DWORD check = count > 20 ? 1 : count;
    for (DWORD i = 0; i < check; ++i) {
        ComPtr<IShellItem> item;
        PWSTR name = nullptr;
        if (FAILED(items->GetItemAt(i, &item)) ||
            FAILED(item->GetDisplayName(SIGDN_FILESYSPATH, &name)) || !name) return false;
        const auto ext = PathFindExtensionW(name);
        const bool ok = !_wcsicmp(ext, L".pdf") || !_wcsicmp(ext, L".docx") ||
                        !_wcsicmp(ext, L".dotx") || !_wcsicmp(ext, L".xml");
        CoTaskMemFree(name);
        if (!ok) return false;
    }
    return true;
}

class __declspec(uuid(PD_ROOT)) MenuCommand final :
    public RuntimeClass<RuntimeClassFlags<ClassicCom>, IExplorerCommand> {
    ULONG index;
public:
    explicit MenuCommand(ULONG action = actionCount) noexcept : index(action) {}

    IFACEMETHODIMP GetTitle(IShellItemArray*, PWSTR* output) override {
        if (index == actionCount) return SHStrDupW(L"PseudoDoc", output);
        const auto lang = PRIMARYLANGID(GetUserDefaultUILanguage());
        return SHStrDupW(titles[index][lang == LANG_GERMAN ? 0 : lang == LANG_ITALIAN ? 1 : 2], output);
    }
    IFACEMETHODIMP GetIcon(IShellItemArray*, PWSTR* output) override {
        *output = nullptr;
        if (index != actionCount) return E_NOTIMPL;
        WCHAR path[1024];
        const auto len = GetModuleFileNameW(reinterpret_cast<HMODULE>(&__ImageBase), path, ARRAYSIZE(path));
        if (!len || len >= ARRAYSIZE(path) || !PathRemoveFileSpecW(path) ||
            wcscat_s(path, L"\\PseudoDoc.exe,0") != 0) return E_FAIL;
        return SHStrDupW(path, output);
    }
    IFACEMETHODIMP GetToolTip(IShellItemArray*, PWSTR* output) override {
        *output = nullptr;
        return E_NOTIMPL;
    }
    IFACEMETHODIMP GetCanonicalName(GUID* id) override {
        if (index != actionCount) return CLSIDFromString(servers[index], id);
        *id = __uuidof(MenuCommand);
        return S_OK;
    }
    IFACEMETHODIMP GetState(IShellItemArray* items, BOOL, EXPCMDSTATE* state) override {
        *state = supported(items) ? ECS_ENABLED : ECS_HIDDEN;
        return S_OK;
    }
    IFACEMETHODIMP Invoke(IShellItemArray* items, IBindCtx*) override {
        if (index == actionCount || !supported(items)) return E_INVALIDARG;
        GUID id;
        HRESULT hr = GetCanonicalName(&id);
        ComPtr<IObjectWithSelection> receiver;
        if (SUCCEEDED(hr)) hr = CoCreateInstance(id, nullptr, CLSCTX_LOCAL_SERVER, IID_PPV_ARGS(&receiver));
        ComPtr<IExecuteCommand> action;
        if (SUCCEEDED(hr)) hr = receiver.As(&action);
        if (SUCCEEDED(hr)) hr = receiver->SetSelection(items);
        if (SUCCEEDED(hr)) hr = action->Execute();
        return hr;
    }
    IFACEMETHODIMP GetFlags(EXPCMDFLAGS* flags) override {
        *flags = index == actionCount ? ECF_HASSUBCOMMANDS : ECF_DEFAULT;
        return S_OK;
    }
    IFACEMETHODIMP EnumSubCommands(IEnumExplorerCommand** result) override;
};

class Commands final : public RuntimeClass<RuntimeClassFlags<ClassicCom>, IEnumExplorerCommand> {
    ULONG current;
public:
    explicit Commands(ULONG start = 0) noexcept : current(start) {}
    IFACEMETHODIMP Next(ULONG count, IExplorerCommand** results, ULONG* fetched) override {
        if (!results || (!fetched && count != 1)) return E_POINTER;
        if (fetched) *fetched = 0;
        ULONG n = 0;
        while (n < count && current < actionCount) {
            auto action = Make<MenuCommand>(current);
            if (!action) {
                current -= n;
                while (n) results[--n]->Release();
                return E_OUTOFMEMORY;
            }
            results[n++] = action.Detach();
            ++current;
        }
        if (fetched) *fetched = n;
        return n == count ? S_OK : S_FALSE;
    }
    IFACEMETHODIMP Skip(ULONG n) override {
        if (n > actionCount - current) { current = actionCount; return S_FALSE; }
        current += n;
        return S_OK;
    }
    IFACEMETHODIMP Reset() override { current = 0; return S_OK; }
    IFACEMETHODIMP Clone(IEnumExplorerCommand** result) override {
        *result = Make<Commands>(current).Detach();
        return *result ? S_OK : E_OUTOFMEMORY;
    }
};

HRESULT MenuCommand::EnumSubCommands(IEnumExplorerCommand** result) {
    *result = nullptr;
    if (index != actionCount) return E_NOTIMPL;
    *result = Make<Commands>().Detach();
    return *result ? S_OK : E_OUTOFMEMORY;
}

CoCreatableClass(MenuCommand);
STDAPI DllGetClassObject(REFCLSID id, REFIID iid, void** obj) {
    return Module<InProc>::GetModule().GetClassObject(id, iid, obj);
}
STDAPI DllCanUnloadNow() {
    return Module<InProc>::GetModule().Terminate() ? S_OK : S_FALSE;
}
