# Adds the practice test bundle to a throwaway copy of the Xcode project (never committed)
require "xcodeproj"
pr = Xcodeproj::Project.open("ios/App/App.xcodeproj"); app = pr.targets.find { |t| t.name == "App" }
t = pr.new_target(:unit_test_bundle, "PayTests", :ios, "17.0"); g = pr.main_group.new_group("PayTests")
t.add_file_references([g.new_file(File.expand_path("tools/pay-practice/PayTests.swift"))]); t.add_resources([g.new_file(File.expand_path("ios/App/App/Mileset.storekit"))]); t.add_dependency(app)
t.build_configurations.each { |c| c.build_settings.merge!("PRODUCT_NAME" => "PayTests", "TEST_HOST" => "$(BUILT_PRODUCTS_DIR)/App.app/App", "BUNDLE_LOADER" => "$(TEST_HOST)", "SWIFT_VERSION" => "5.0", "GENERATE_INFOPLIST_FILE" => "YES", "PRODUCT_BUNDLE_IDENTIFIER" => "com.milesetapp.paytests", "CODE_SIGNING_ALLOWED" => "NO") }
s = Xcodeproj::XCScheme.new; s.add_build_target(app); s.add_test_target(t); s.save_as(pr.path, "PayPractice", true); pr.save
