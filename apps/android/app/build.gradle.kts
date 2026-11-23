plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

// Release signing. The upload key and its passwords live outside the repo, in the developer's
// ~/.gradle/gradle.properties (INCLUSION_UPLOAD_*). Without them, release builds stay unsigned,
// so CI and other machines still build.
val uploadStoreFile = providers.gradleProperty("INCLUSION_UPLOAD_STORE_FILE").orNull

android {
    namespace = "app.inclusion"
    compileSdk = 37
    defaultConfig {
        applicationId = "app.inclusion"
        minSdk = 28
        targetSdk = 37
        versionCode = 1
        versionName = "0.0.1"
        // The patient web app's origin: public trial manifest and bundles, and the clinician viewer
        // that opens shared briefs (/b/{id}#{key}).
        buildConfigField("String", "PUBLIC_APP_URL", "\"https://inclusion-2fd28-app.web.app\"")
    }
    signingConfigs {
        if (uploadStoreFile != null) {
            create("upload") {
                storeFile = file(uploadStoreFile)
                storePassword = providers.gradleProperty("INCLUSION_UPLOAD_STORE_PASSWORD").get()
                keyAlias = providers.gradleProperty("INCLUSION_UPLOAD_KEY_ALIAS").get()
                keyPassword = providers.gradleProperty("INCLUSION_UPLOAD_KEY_PASSWORD").get()
            }
        }
    }
    buildTypes {
        debug {
            // Local development only: the App Check debug token registered by Terraform
            // (google_firebase_app_check_debug_token.android_dev), read from the git-ignored web env file.
            val env = rootProject.file("../web/.env.local").takeIf { it.exists() }?.readLines().orEmpty()
            val token = env.firstOrNull { it.startsWith("VITE_APPCHECK_DEBUG_TOKEN=") }?.substringAfter("=")?.trim().orEmpty()
            buildConfigField("String", "APPCHECK_DEBUG_TOKEN", "\"$token\"")
        }
        release {
            if (uploadStoreFile != null) signingConfig = signingConfigs.getByName("upload")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // Compose UI tests run on the JVM with Robolectric (no device needed).
    testOptions { unitTests.isIncludeAndroidResources = true }
}

// OPS-03 (contract C6): the Model Report Card ships as an asset copied from
// eval/results/report-card.json at build time, the same file the web imports.
abstract class CopyReportCard : DefaultTask() {
    @get:InputFile @get:PathSensitive(PathSensitivity.NONE) abstract val card: RegularFileProperty
    @get:OutputDirectory abstract val out: DirectoryProperty

    @TaskAction
    fun copy() {
        val dir = out.get().asFile
        dir.mkdirs()
        card.get().asFile.copyTo(dir.resolve("report-card.json"), overwrite = true)
    }
}

val copyReportCard = tasks.register<CopyReportCard>("copyReportCard") {
    card.set(rootProject.file("../../eval/results/report-card.json"))
}

androidComponents {
    onVariants { variant -> variant.sources.assets?.addGeneratedSourceDirectory(copyReportCard, CopyReportCard::out) }
}

// Composition root: wires domain, records and infra. The google-services plugin is applied
// only when google-services.json is present (it is git-ignored).
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":records"))
    implementation(project(":application"))
    implementation(project(":infra"))
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.appcheck.playintegrity)
    debugImplementation(libs.firebase.appcheck.debug)
    implementation(libs.compose.material.icons)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.navigation.compose)
    // REC-03: the patient portal's sign-in opens in a Custom Tab.
    implementation(libs.androidx.browser)
    implementation(libs.work.runtime)
    // Hearth pairing QR: ZXing core draws and decodes it; CameraX shows the camera (no cloud).
    implementation(libs.zxing.core)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.biometric)
    implementation(libs.lifecycle.process)

    testImplementation(libs.kotlin.test)
    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.work.testing)
    debugImplementation(libs.compose.ui.test.manifest)
}

// The copy tests read every string catalog in the source tree.
tasks.withType<Test>().configureEach {
    inputs.dir(file("src/main/res")).withPathSensitivity(PathSensitivity.RELATIVE)
}
