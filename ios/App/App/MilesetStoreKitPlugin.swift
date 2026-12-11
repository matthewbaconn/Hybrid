import Foundation
import Capacitor
import StoreKit
import UIKit

@objc(MilesetStoreKitPlugin)
public class MilesetStoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetStoreKitPlugin"
    public let jsName = "MilesetStoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "currentEntitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manageSubscriptions", returnType: CAPPluginReturnPromise)
    ]

    private static let defaultProductIds = ["mileset_monthly", "mileset_yearly"]
    private var updatesTask: Task<Void, Never>?

    override public func load() {
        updatesTask = Task.detached { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let tx) = result {
                    await tx.finish()
                    self?.notifyListeners("transactionUpdated", data: [
                        "signedTransaction": result.jwsRepresentation,
                        "productId": tx.productID,
                        "transactionId": String(tx.id),
                        "originalTransactionId": String(tx.originalID)
                    ])
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        let ids = call.getArray("productIds", String.self) ?? Self.defaultProductIds
        Task {
            do {
                let products = try await Product.products(for: ids)
                var out: [[String: Any]] = []
                for p in products {
                    var row: [String: Any] = [
                        "id": p.id,
                        "displayName": p.displayName,
                        "description": p.description,
                        "displayPrice": p.displayPrice,
                        "price": NSDecimalNumber(decimal: p.price).doubleValue
                    ]
                    if let sub = p.subscription, let intro = sub.introductoryOffer {
                        row["introTrialDays"] = intro.paymentMode == .freeTrial ? (intro.period.unit == .week ? intro.period.value * 7 : intro.period.value) : 0
                        row["introDisplayPrice"] = intro.displayPrice
                        // Apple 3.1.2: the paywall only offers the free trial to someone the App Store will actually give it to
                        row["introEligible"] = await sub.isEligibleForIntroOffer
                    } else if p.subscription != nil {
                        row["introEligible"] = false
                    }
                    out.append(row)
                }
                call.resolve(["products": out])
            } catch {
                call.reject("Could not load App Store plans: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"), !productId.isEmpty else {
            call.reject("Missing productId")
            return
        }
        Task { @MainActor in
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("Subscription product is not available yet.")
                    return
                }
                var options = Set<Product.PurchaseOption>()
                if let tok = call.getString("appAccountToken"), let uuid = UUID(uuidString: tok) {
                    options.insert(.appAccountToken(uuid))
                }
                let result = try await product.purchase(options: options)
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let tx):
                        await tx.finish()
                        call.resolve([
                            "purchased": true,
                            "signedTransaction": verification.jwsRepresentation,
                            "productId": tx.productID,
                            "transactionId": String(tx.id),
                            "originalTransactionId": String(tx.originalID)
                        ])
                    case .unverified(_, let error):
                        call.reject("Purchase verification failed: \(error.localizedDescription)")
                    }
                case .userCancelled:
                    call.resolve(["cancelled": true])
                case .pending:
                    call.resolve(["pending": true])
                @unknown default:
                    call.resolve(["cancelled": true])
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                var txs: [[String: Any]] = []
                for await result in Transaction.currentEntitlements {
                    if case .verified(let tx) = result {
                        txs.append([
                            "signedTransaction": result.jwsRepresentation,
                            "productId": tx.productID,
                            "transactionId": String(tx.id),
                            "originalTransactionId": String(tx.originalID)
                        ])
                    }
                }
                call.resolve(["transactions": txs])
            } catch {
                call.reject("Restore failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func currentEntitlements(_ call: CAPPluginCall) {
        Task {
            var txs: [[String: Any]] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let tx) = result {
                    txs.append([
                        "signedTransaction": result.jwsRepresentation,
                        "productId": tx.productID,
                        "transactionId": String(tx.id),
                        "originalTransactionId": String(tx.originalID)
                    ])
                }
            }
            call.resolve(["transactions": txs])
        }
    }

    @objc func manageSubscriptions(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = UIApplication.shared.connectedScenes
                .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene else {
                call.reject("No active window scene.")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve(["opened": true])
            } catch {
                call.reject("Could not open App Store subscriptions: \(error.localizedDescription)")
            }
        }
    }
}
