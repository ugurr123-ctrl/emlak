import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

// The native shell bundles the entire local UI. Only this isolated bridge may
// access the first-party CRM API, with the authenticated cookie in Keychain.
import Foundation
import Security

private enum MulkProSessionStore {
    static let service = "com.ugurbilgin.mulkpro.crm-session"
    static let account = "session-token"
    static let cookieName = "__Host-mulkpro_session"
    static let marker = "mulkproNativeSessionInitialized"
    static var query: [String: Any] {[
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: account
    ]}
    static func prepare() {
        // Keychain entries can outlive uninstallation. Never reuse an old
        // installation's login cookie after a fresh installation.
        if !UserDefaults.standard.bool(forKey: marker) {
            clear()
            UserDefaults.standard.set(true, forKey: marker)
        }
    }
    static func read() -> String? {
        var q = query
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data,
              let token = String(data: data, encoding: .utf8),
              token.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else { return nil }
        return token
    }
    static func save(_ token: String) -> Bool {
        guard let data = token.data(using: .utf8) else { return false }
        let attributes: [String:Any] = [kSecValueData as String: data,
            kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String:data] as CFDictionary)
        if status == errSecSuccess { return true }
        guard status == errSecItemNotFound else { return false }
        var insert = query
        for (k,v) in attributes { insert[k] = v }
        return SecItemAdd(insert as CFDictionary,nil) == errSecSuccess
    }
    static func clear() { SecItemDelete(query as CFDictionary) }
}

private final class MulkProNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@objc(MulkProCRMPlugin)
public final class MulkProCRMPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MulkProCRMPlugin"
    public let jsName = "MulkProCRM"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)]
    private let origin = "https://mulkpro.keyubu.link"
    private let host = "mulkpro.keyubu.link"
    private let route = #"^/api/cloud/(?:status|register|login|logout|invite|office/(?:members(?:/[a-f0-9-]{36}(?:/(?:role|profile))?)?|invites/[a-f0-9-]{36}(?:/role)?|invite|join)|media/(?:missing|[a-f0-9]{64})|workspace(?:/version)?)$"#
    private lazy var session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCache = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 90
        configuration.timeoutIntervalForResource = 180
        return URLSession(configuration: configuration, delegate: MulkProNoRedirect(), delegateQueue: nil)
    }()
    public override func load() { MulkProSessionStore.prepare() }

    @objc public func request(_ call: CAPPluginCall) {
        guard let path = call.getString("path"),
              path.range(of: route, options: .regularExpression) != nil,
              let url = URL(string: origin + path),
              url.scheme == "https", url.host == host,
              url.query == nil, url.fragment == nil else { call.reject("Geçersiz MülkPro API yolu."); return }
        let method = (call.getString("method") ?? "GET").uppercased()
        guard ["GET","POST","PUT","DELETE"].contains(method) else { call.reject("Geçersiz işlem."); return }
        var request = URLRequest(url: url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval: path.contains("/media/") ? 180 : 90)
        request.httpMethod = method
        request.httpShouldHandleCookies = false
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        if method != "GET" { request.setValue(origin, forHTTPHeaderField: "Origin") }
        if let headers = call.getObject("headers") {
            for (key,raw) in headers {
                let lower = key.lowercased()
                guard ["content-type","x-mulkpro-account","x-mulkpro-workspace"].contains(lower), let value = raw as? String,
                      value.utf8.count <= 256, !value.contains("\r"), !value.contains("\n") else { continue }
                request.setValue(value, forHTTPHeaderField: lower)
            }
        }
        let previous = MulkProSessionStore.read()
        if let token = previous { request.setValue(MulkProSessionStore.cookieName + "=" + token, forHTTPHeaderField: "Cookie") }
        if let raw = call.getString("bodyBase64") {
            guard raw.utf8.count <= 180_000_000, let data = Data(base64Encoded: raw), data.count <= 128*1024*1024 else { call.reject("Medya boyut sınırını aşıyor.");return }
            request.httpBody = data
        } else if let text = call.getString("bodyText") {
            guard text.utf8.count <= 16*1024*1024 else { call.reject("İstek boyut sınırını aşıyor.");return }
            request.httpBody = Data(text.utf8)
        }
        session.dataTask(with: request) { data,response,error in
            guard error == nil, let http = response as? HTTPURLResponse,
                  let actualURL = http.url, actualURL.scheme == "https", actualURL.host == self.host,
                  let data = data, data.count <= 128*1024*1024 else {
                call.reject("MülkPro sunucusuna güvenli bağlantı kurulamadı."); return
            }
            if (300..<400).contains(http.statusCode) { call.reject("Sunucu yönlendirmesi güvenlik nedeniyle engellendi.");return }
            if ["/api/cloud/login","/api/cloud/register"].contains(path) && (200..<300).contains(http.statusCode) {
                var headers: [String:String] = [:]
                for (k,v) in http.allHeaderFields { if let key=k as? String,let value=v as? String {headers[key]=value} }
                let cookies = HTTPCookie.cookies(withResponseHeaderFields:headers,for:url)
                guard let cookie = cookies.first(where: { $0.name == MulkProSessionStore.cookieName && $0.isSecure && $0.isHTTPOnly && $0.path == "/" && $0.domain == self.host && $0.value.range(of:"^[A-Za-z0-9_-]{43}$",options:.regularExpression) != nil }),
                      MulkProSessionStore.save(cookie.value) else { call.reject("Oturum cihazda güvenli olarak saklanamadı.");return }
            }
            if (path == "/api/cloud/logout" && (200..<300).contains(http.statusCode)) || http.statusCode == 401 {
                if MulkProSessionStore.read() == previous { MulkProSessionStore.clear() }
            }
            let type = http.value(forHTTPHeaderField:"Content-Type") ?? "application/octet-stream"
            // No response headers (including Set-Cookie) are exposed to JavaScript.
            if type.lowercased().contains("application/json"), let body = String(data:data,encoding:.utf8) {
                call.resolve(["status":http.statusCode,"contentType":type,"bodyText":body])
            } else {
                call.resolve(["status":http.statusCode,"contentType":type,"bodyBase64":data.base64EncodedString()])
            }
        }.resume()
    }
}

// Add-only Photos access; originals transferred one at a time, with no reads
// from the user's photo library and no network transfer.
import Photos
import ImageIO
import UniformTypeIdentifiers

@objc(MulkProGalleryPlugin)
public final class MulkProGalleryPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MulkProGalleryPlugin"
    public let jsName = "MulkProGallery"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "savePhoto", returnType: CAPPluginReturnPromise)
    ]
    private let maxBytes = 32 * 1024 * 1024
    private func granted(_ status: PHAuthorizationStatus) -> Bool {
        return status == .authorized || status == .limited
    }
    @objc public func authorize(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let status = PHPhotoLibrary.authorizationStatus(for: .addOnly)
            if status == .notDetermined {
                PHPhotoLibrary.requestAuthorization(for: .addOnly) { newStatus in
                    call.resolve(["granted": self.granted(newStatus)])
                }
            } else {
                call.resolve(["granted": self.granted(status)])
            }
        }
    }
    @objc public func savePhoto(_ call: CAPPluginCall) {
        guard granted(PHPhotoLibrary.authorizationStatus(for: .addOnly)) else {
            call.reject("Fotoğraflara ekleme izni gerekli."); return
        }
        guard let encoded = call.getString("dataBase64"),
              encoded.utf8.count <= (maxBytes + 2) / 3 * 4,
              let data = Data(base64Encoded: encoded),
              !data.isEmpty, data.count <= maxBytes,
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(source) > 0,
              let sourceType = CGImageSourceGetType(source),
              let imageType = UTType(sourceType as String),
              imageType.conforms(to: .image) else {
            call.reject("Fotoğraf biçimi veya boyutu desteklenmiyor."); return
        }
        PHPhotoLibrary.shared().performChanges({
            let request = PHAssetCreationRequest.forAsset()
            let options = PHAssetResourceCreationOptions()
            options.uniformTypeIdentifier = imageType.identifier
            options.originalFilename = "MulkPro-" + UUID().uuidString + "." + (imageType.preferredFilenameExtension ?? "img")
            request.addResource(with: .photo, data: data, options: options)
        }) { success, error in
            if success { call.resolve(["saved": true]) }
            else { call.reject("Fotoğraf galeriye kaydedilemedi.", nil, error) }
        }
    }
}

final class MulkProBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MulkProCRMPlugin())
        bridge?.registerPluginInstance(MulkProGalleryPlugin())
    }
}
