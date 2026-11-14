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
        release {
            if (uploadStoreFile != null) signingConfig = signingConfigs.getByName("upload")
        }
    }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

// Composition root: wires domain, records and infra. The google-services plugin is applied
// only when google-services.json is present (it is git-ignored).
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":records"))
    implementation(project(":infra"))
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
}
