import Foundation
import Capacitor
import AuthenticationServices
import CryptoKit
import UIKit

@objc(MilesetGoogleAuthPlugin)
public class MilesetGoogleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    public let identifier = "MilesetGoogleAuthPlugin"
    public let jsName = "MilesetGoogleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]

    private var authSession: ASWebAuthenticationSession?

    @objc func authorize(_ call: CAPPluginCall) {
        guard let clientId = call.getString("clientId")?.trimmingCharacters(in: .whitespacesAndNewlines),
              !clientId.isEmpty else {
            call.reject("Google sign-in is not configured for iOS yet.")
            return
        }

        let reversedScheme = clientId.split(separator: ".").reversed().joined(separator: ".")
        let redirectUri = "\(reversedScheme):/oauthredirect"
        let codeVerifier = randomUrlSafe(length: 48)
        let state = randomUrlSafe(length: 24)

        let challengeData = Data(SHA256.hash(data: Data(codeVerifier.utf8)))
        let codeChallenge = base64Url(challengeData)

        var comps = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        comps.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirectUri),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: codeChallenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state)
        ]

        guard let authUrl = comps.url else {
            call.reject("Could not build Google sign-in link.")
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let session = ASWebAuthenticationSession(url: authUrl, callbackURLScheme: reversedScheme) { [weak self] callbackURL, error in
                self?.authSession = nil
                if let err = error as NSError?,
                   err.domain == ASWebAuthenticationSessionError.errorDomain,
                   err.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                    call.resolve(["cancelled": true])
                    return
                }
                if let error = error {
                    call.reject("Google sign-in failed: \(error.localizedDescription)")
                    return
                }
                guard let url = callbackURL,
                      let cbComps = URLComponents(url: url, resolvingAgainstBaseURL: false),
                      let items = cbComps.queryItems else {
                    call.reject("Google sign-in returned an invalid response.")
                    return
                }
                if let errParam = items.first(where: { $0.name == "error" })?.value {
                    if errParam == "access_denied" {
                        call.resolve(["cancelled": true])
                    } else {
                        call.reject("Google sign-in was cancelled or refused.")
                    }
                    return
                }
                let returnedState = items.first(where: { $0.name == "state" })?.value
                guard returnedState == state,
                      let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
                    call.reject("Google sign-in could not be verified.")
                    return
                }

                self?.exchangeCode(code: code, verifier: codeVerifier, clientId: clientId, redirectUri: redirectUri, call: call)
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session
            if !session.start() {
                self.authSession = nil
                call.reject("Could not start Google sign-in.")
            }
        }
    }

    private func exchangeCode(code: String, verifier: String, clientId: String, redirectUri: String, call: CAPPluginCall) {
        var req = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var bodyComps = URLComponents()
        bodyComps.queryItems = [
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "code_verifier", value: verifier),
            URLQueryItem(name: "redirect_uri", value: redirectUri),
            URLQueryItem(name: "grant_type", value: "authorization_code")
        ]
        req.httpBody = bodyComps.percentEncodedQuery?.data(using: .utf8)

        URLSession.shared.dataTask(with: req) { data, response, err in
            if let err = err {
                call.reject("Google token check failed: \(err.localizedDescription)")
                return
            }
            guard let data = data,
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let idToken = json["id_token"] as? String, !idToken.isEmpty else {
                call.reject("Google sign-in did not return an ID token.")
                return
            }
            call.resolve(["idToken": idToken])
        }.resume()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? UIWindow()
    }

    private func randomUrlSafe(length: Int) -> String {
        var bytes = [UInt8](repeating: 0, count: length)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64Url(Data(bytes))
    }

    private func base64Url(_ data: Data) -> String {
        return data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
