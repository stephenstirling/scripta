// Scripta's entries in Windows 11's own right-click menu (not "Show more options"): a "Scripta" flyout whose
// commands start Scripta.exe with the same switches as the classic menu (launcher/Scripta/FileRequest.cs).
// Explorer loads this DLL through the identity package (Identity/AppxManifest.xml), in a surrogate process, so it
// stays small: it decides which commands fit the selection and starts Scripta.exe from its own folder.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <algorithm>
#include <atomic>
#include <cwctype>
#include <iterator>
#include <new>
#include <string>
#include <vector>

namespace {
// Must match the Clsid values in Identity/AppxManifest.xml.
const CLSID RootId     = { 0xabe2b724, 0x2da7, 0x4b4d, {0x85,0x78,0x97,0x1a,0x8e,0xc0,0xc9,0xb1} };
const CLSID CombineId  = { 0x17d389c5, 0x0eca, 0x4a79, {0x8f,0xaf,0xb9,0x18,0xaa,0x2b,0xcf,0x1a} };
const CLSID CompressId = { 0xdfe7e0e6, 0xbe66, 0x4d78, {0xad,0x7f,0xd8,0x90,0x4e,0xe6,0x39,0x9b} };
const CLSID OcrId      = { 0x4bfec17a, 0x1ab6, 0x4b2f, {0x8e,0x98,0xfe,0xe7,0xf4,0x74,0x2c,0x61} };
const CLSID ConvertId  = { 0xf051daac, 0xb111, 0x417e, {0xb9,0xc1,0x99,0x55,0x41,0x3e,0x48,0x7a} };

enum class Kind { Root, Combine, Compress, Ocr, Convert };
constexpr Kind SubCommands[] = { Kind::Combine, Kind::Compress, Kind::Ocr, Kind::Convert };
constexpr ULONG SubCommandCount = static_cast<ULONG>(std::size(SubCommands));

// What Convert to PDF accepts. Must match the ItemType list in Identity/AppxManifest.xml and the ScriptaConvert
// verbs in installer/Scripta.iss.
const wchar_t* const ConvertibleExtensions[] = {
    L".doc", L".docx", L".odt", L".rtf", L".txt", L".md", L".html", L".htm", L".xls", L".xlsx", L".ods", L".csv",
    L".ppt", L".pptx", L".odp", L".png", L".jpg", L".jpeg", L".gif", L".bmp", L".tif", L".tiff", L".webp",
};

HMODULE g_module = nullptr;
std::atomic<long> g_objects{0};
std::atomic<long> g_locks{0};

struct Info { const CLSID* id; const wchar_t* title; const wchar_t* tip; const wchar_t* action; };

Info InfoFor(Kind kind) {
    switch (kind) {
    case Kind::Root:     return { &RootId, L"Scripta", L"Work on these files with Scripta", nullptr };
    case Kind::Combine:  return { &CombineId, L"Combine into one PDF", L"Open the files together in Scripta's merge tool", L"--combine" };
    case Kind::Compress: return { &CompressId, L"Compress", L"Make the PDFs smaller with Scripta", L"--compress" };
    case Kind::Ocr:      return { &OcrId, L"Make searchable", L"Recognise the text in scanned PDFs with Scripta", L"--ocr" };
    default:             return { &ConvertId, L"Convert to PDF", L"Turn the files into PDFs with Scripta", L"--convert" };
    }
}

bool KindFor(REFCLSID id, Kind* kind) {
    for (Kind candidate : { Kind::Root, Kind::Combine, Kind::Compress, Kind::Ocr, Kind::Convert }) {
        if (IsEqualCLSID(id, *InfoFor(candidate).id)) { *kind = candidate; return true; }
    }
    return false;
}

std::wstring ScriptaExe() {
    std::wstring path(MAX_PATH, L'\0');
    for (;;) {
        DWORD length = GetModuleFileNameW(g_module, path.data(), static_cast<DWORD>(path.size()));
        if (length == 0) return {};
        if (length < path.size()) { path.resize(length); break; }
        path.resize(path.size() * 2);
    }
    path.resize(path.find_last_of(L'\\') + 1);
    return path + L"Scripta.exe";
}

std::wstring Lower(std::wstring value) {
    std::transform(value.begin(), value.end(), value.begin(), [](wchar_t c) { return static_cast<wchar_t>(std::towlower(c)); });
    return value;
}

// Only real files count: libraries, search results without a path, and folders hide the commands.
std::vector<std::wstring> FilePaths(IShellItemArray* items) {
    std::vector<std::wstring> paths;
    DWORD count = 0;
    if (!items || FAILED(items->GetCount(&count))) return paths;
    for (DWORD i = 0; i < count; ++i) {
        IShellItem* item = nullptr;
        if (FAILED(items->GetItemAt(i, &item)) || !item) return {};
        SFGAOF attributes = 0;
        PWSTR path = nullptr;
        HRESULT hr = item->GetAttributes(SFGAO_FOLDER | SFGAO_FILESYSTEM, &attributes);
        if (SUCCEEDED(hr)) hr = item->GetDisplayName(SIGDN_FILESYSPATH, &path);
        item->Release();
        if (FAILED(hr) || !path || (attributes & SFGAO_FOLDER) || !(attributes & SFGAO_FILESYSTEM)) {
            CoTaskMemFree(path);
            return {};
        }
        paths.emplace_back(path);
        CoTaskMemFree(path);
    }
    return paths;
}

bool IsPdf(const std::wstring& path) { return Lower(PathFindExtensionW(path.c_str())) == L".pdf"; }

bool IsConvertible(const std::wstring& path) {
    auto extension = Lower(PathFindExtensionW(path.c_str()));
    return std::any_of(std::begin(ConvertibleExtensions), std::end(ConvertibleExtensions),
                       [&](const wchar_t* candidate) { return extension == candidate; });
}

bool Fits(Kind kind, const std::vector<std::wstring>& paths) {
    if (paths.empty()) return false;
    switch (kind) {
    case Kind::Root:
        return std::any_of(std::begin(SubCommands), std::end(SubCommands), [&](Kind k) { return Fits(k, paths); });
    case Kind::Combine:
        return paths.size() > 1 && std::all_of(paths.begin(), paths.end(), IsPdf);
    case Kind::Compress:
    case Kind::Ocr:
        return std::all_of(paths.begin(), paths.end(), IsPdf);
    default:
        return std::all_of(paths.begin(), paths.end(), IsConvertible);
    }
}

// Quoting by the rules CommandLineToArgvW reads back.
std::wstring Quote(const std::wstring& value) {
    std::wstring out = L"\"";
    size_t slashes = 0;
    for (wchar_t ch : value) {
        if (ch == L'\\') { ++slashes; continue; }
        if (ch == L'"') { out.append(slashes * 2 + 1, L'\\'); out.push_back(ch); slashes = 0; continue; }
        out.append(slashes, L'\\');
        slashes = 0;
        out.push_back(ch);
    }
    out.append(slashes * 2, L'\\');
    out.push_back(L'"');
    return out;
}

HRESULT Launch(const std::wstring& exe, const std::wstring& arguments) {
    std::wstring command = Quote(exe) + L" " + arguments;
    STARTUPINFOW startup{};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION process{};
    if (!CreateProcessW(exe.c_str(), command.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr, &startup, &process))
        return HRESULT_FROM_WIN32(GetLastError());
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return S_OK;
}

HRESULT CopyText(const wchar_t* value, LPWSTR* result) {
    if (!result) return E_POINTER;
    return SHStrDupW(value, result);
}

class Command final : public IExplorerCommand {
public:
    explicit Command(Kind kind) : kind_(kind) { ++g_objects; }
    ~Command() { --g_objects; }

    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (iid != IID_IUnknown && iid != IID_IExplorerCommand) return E_NOINTERFACE;
        *out = static_cast<IExplorerCommand*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs_; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG n = --refs_; if (!n) delete this; return n; }

    HRESULT STDMETHODCALLTYPE GetTitle(IShellItemArray*, LPWSTR* title) override { return CopyText(InfoFor(kind_).title, title); }
    HRESULT STDMETHODCALLTYPE GetToolTip(IShellItemArray*, LPWSTR* tip) override { return CopyText(InfoFor(kind_).tip, tip); }
    HRESULT STDMETHODCALLTYPE GetIcon(IShellItemArray*, LPWSTR* icon) override {
        if (kind_ != Kind::Root) { if (icon) *icon = nullptr; return E_NOTIMPL; }
        return CopyText((L"\"" + ScriptaExe() + L"\",0").c_str(), icon);
    }
    HRESULT STDMETHODCALLTYPE GetCanonicalName(GUID* guid) override {
        if (!guid) return E_POINTER;
        *guid = *InfoFor(kind_).id;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetState(IShellItemArray* items, BOOL, EXPCMDSTATE* state) override {
        if (!state) return E_POINTER;
        *state = Fits(kind_, FilePaths(items)) ? ECS_ENABLED : ECS_HIDDEN;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE GetFlags(EXPCMDFLAGS* flags) override {
        if (!flags) return E_POINTER;
        *flags = kind_ == Kind::Root ? ECF_HASSUBCOMMANDS : ECF_DEFAULT;
        return S_OK;
    }
    HRESULT STDMETHODCALLTYPE EnumSubCommands(IEnumExplorerCommand** commands) override;

    // Scripta joins files that arrive from several launches into one request, so a selection too long for one
    // command line (CreateProcess stops at 32,767 characters) goes out in several.
    HRESULT STDMETHODCALLTYPE Invoke(IShellItemArray* items, IBindCtx*) override {
        const wchar_t* action = InfoFor(kind_).action;
        if (!action) return E_NOTIMPL;
        auto paths = FilePaths(items);
        if (!Fits(kind_, paths)) return E_INVALIDARG;
        auto exe = ScriptaExe();
        if (exe.empty() || GetFileAttributesW(exe.c_str()) == INVALID_FILE_ATTRIBUTES)
            return HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);

        const size_t maxArguments = 30000;
        const std::wstring verb = action;
        std::wstring arguments = verb;
        for (const auto& path : paths) {
            auto quoted = Quote(path);
            if (arguments.size() > verb.size() && arguments.size() + 1 + quoted.size() > maxArguments) {
                HRESULT hr = Launch(exe, arguments);
                if (FAILED(hr)) return hr;
                arguments = verb;
            }
            arguments += L" " + quoted;
        }
        return Launch(exe, arguments);
    }

private:
    std::atomic<ULONG> refs_{1};
    Kind kind_;
};

class SubCommandList final : public IEnumExplorerCommand {
public:
    SubCommandList() { ++g_objects; }
    ~SubCommandList() { --g_objects; }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (iid != IID_IUnknown && iid != IID_IEnumExplorerCommand) return E_NOINTERFACE;
        *out = static_cast<IEnumExplorerCommand*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs_; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG n = --refs_; if (!n) delete this; return n; }
    HRESULT STDMETHODCALLTYPE Next(ULONG count, IExplorerCommand** out, ULONG* fetched) override {
        if (!out || (count != 1 && !fetched)) return E_POINTER;
        ULONG n = 0;
        while (n < count && position_ < SubCommandCount) {
            out[n] = new (std::nothrow) Command(SubCommands[position_]);
            if (!out[n]) break;
            ++position_;
            ++n;
        }
        if (fetched) *fetched = n;
        return n == count ? S_OK : S_FALSE;
    }
    HRESULT STDMETHODCALLTYPE Skip(ULONG count) override {
        position_ = std::min(SubCommandCount, position_ + count);
        return position_ == SubCommandCount ? S_FALSE : S_OK;
    }
    HRESULT STDMETHODCALLTYPE Reset() override { position_ = 0; return S_OK; }
    HRESULT STDMETHODCALLTYPE Clone(IEnumExplorerCommand** out) override {
        if (!out) return E_POINTER;
        auto copy = new (std::nothrow) SubCommandList();
        if (!copy) return E_OUTOFMEMORY;
        copy->position_ = position_;
        *out = copy;
        return S_OK;
    }
private:
    std::atomic<ULONG> refs_{1};
    ULONG position_{0};
};

HRESULT Command::EnumSubCommands(IEnumExplorerCommand** commands) {
    if (!commands) return E_POINTER;
    *commands = nullptr;
    if (kind_ != Kind::Root) return E_NOTIMPL;
    *commands = new (std::nothrow) SubCommandList();
    return *commands ? S_OK : E_OUTOFMEMORY;
}

class ClassFactory final : public IClassFactory {
public:
    explicit ClassFactory(Kind kind) : kind_(kind) { ++g_objects; }
    ~ClassFactory() { --g_objects; }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void** out) override {
        if (!out) return E_POINTER;
        *out = nullptr;
        if (iid != IID_IUnknown && iid != IID_IClassFactory) return E_NOINTERFACE;
        *out = static_cast<IClassFactory*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs_; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG n = --refs_; if (!n) delete this; return n; }
    HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* outer, REFIID iid, void** out) override {
        if (outer) return CLASS_E_NOAGGREGATION;
        auto command = new (std::nothrow) Command(kind_);
        if (!command) return E_OUTOFMEMORY;
        HRESULT hr = command->QueryInterface(iid, out);
        command->Release();
        return hr;
    }
    HRESULT STDMETHODCALLTYPE LockServer(BOOL lock) override { if (lock) ++g_locks; else --g_locks; return S_OK; }
private:
    std::atomic<ULONG> refs_{1};
    Kind kind_;
};
}

extern "C" BOOL WINAPI DllMain(HINSTANCE instance, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        g_module = instance;
        DisableThreadLibraryCalls(instance);
    }
    return TRUE;
}

// The SDK headers already declare DllCanUnloadNow and DllGetClassObject; ScriptaShell.def exports these under
// those names, which avoids redeclaring them with different linkage.
extern "C" HRESULT WINAPI ScriptaDllCanUnloadNow() {
    return g_objects.load() == 0 && g_locks.load() == 0 ? S_OK : S_FALSE;
}

extern "C" HRESULT WINAPI ScriptaDllGetClassObject(REFCLSID clsid, REFIID iid, void** out) {
    if (!out) return E_POINTER;
    *out = nullptr;
    Kind kind;
    if (!KindFor(clsid, &kind)) return CLASS_E_CLASSNOTAVAILABLE;
    auto factory = new (std::nothrow) ClassFactory(kind);
    if (!factory) return E_OUTOFMEMORY;
    HRESULT hr = factory->QueryInterface(iid, out);
    factory->Release();
    return hr;
}
