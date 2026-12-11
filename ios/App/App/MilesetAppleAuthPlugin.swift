import Foundation
import Capacitor
import AuthenticationServices
import UIKit

@objc(MilesetAppleAuthPlugin)
public class MilesetAppleAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "MilesetAppleAuthPlugin"
    public let jsName = "MilesetAppleAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]

    private var activeCall: CAPPluginCall?

    @objc func authorize(_ call: CAPPluginCall) {
        if activeCall != nil {
            call.reject("Sign in with Apple is already in progress.")
            return
        }
        activeCall = call
        DispatchQueue.main.async {
            let provider = ASAuthorizationAppleIDProvider()
            let request = provider.createRequest()
            request.requestedScopes = [.fullName, .email]
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? UIWindow()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = activeCall else { return }
        activeCall = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential else {
            call.reject("Invalid Apple ID credential.")
            return
        }
        let idToken = cred.identityToken.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        let authCode = cred.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        var fullName = ""
        if let components = cred.fullName {
            fullName = PersonNameComponentsFormatter.localizedString(from: components, style: .default, options: []).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        call.resolve([
            "identityToken": idToken,
            "authorizationCode": authCode,
            "user": cred.user,
            "email": cred.email ?? "",
            "fullName": fullName
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = activeCall else { return }
        activeCall = nil
        let ns = error as NSError
        if ns.domain == ASAuthorizationError.errorDomain, ns.code == ASAuthorizationError.canceled.rawValue {
            call.resolve(["cancelled": true])
            return
        }
        call.reject("Sign in with Apple failed: \(error.localizedDescription)")
    }
}
