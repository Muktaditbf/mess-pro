import java.util.Properties

plugins {
    id("com.android.application") version "9.5.3"
}

// The signing key lives outside the repo. Every update must be signed with the same key, or phones refuse it.
val signing = Properties().apply {
    System.getenv("MESSPRO_KEY_PROPERTIES")?.let { path -> file(path).inputStream().use { load(it) } }
}

android {
    namespace = "io.github.muktaditbf.messpro"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "io.github.muktaditbf.messpro"
        minSdk = 24
        targetSdk = 36
        versionCode = 1 // add 1 for every new APK
        versionName = "1.0"
    }
    signingConfigs {
        create("release") {
            signing.getProperty("storeFile")?.let { storeFile = file(it) }
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
